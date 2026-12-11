const pool = require("../config/db")

// Keeps the form a client fills in to a manageable size
const MAX_SECTIONS = 30
const MAX_OPTIONS = 30

// Sections and options share their editable columns; `kind` is always set by our code
const TABLES = { section: "followup_sections", option: "followup_options" }

const isIdList = (value) =>
    Array.isArray(value) &&
    value.every((id) => Number.isInteger(id) && id > 0 && id <= 2147483647) &&
    new Set(value).size === value.length

// Every section in display order, each with its options in display order
async function findAll() {
    const { rows } = await pool.query(
        `SELECT s.id, s.title, s.info, s.image_filename,
                COALESCE(
                    json_agg(json_build_object('id', o.id, 'title', o.title, 'info', o.info, 'image_filename', o.image_filename)
                             ORDER BY o.sort_order, o.id) FILTER (WHERE o.id IS NOT NULL),
                    '[]'
                ) AS options
         FROM followup_sections s
         LEFT JOIN followup_options o ON o.section_id = s.id
         GROUP BY s.id
         ORDER BY s.sort_order, s.id`,
    )
    return rows
}

// Adds a section at the end of the form; undefined when the form is full
async function createSection({ title, info, image_filename }) {
    const { rows } = await pool.query(
        `INSERT INTO followup_sections (title, info, image_filename, sort_order)
         SELECT $1, $2, $3, COALESCE(MAX(sort_order), 0) + 1 FROM followup_sections
         HAVING COUNT(*) < ${MAX_SECTIONS}
         RETURNING id`,
        [title, info, image_filename],
    )
    return rows[0]
}

// Adds an option at the end of a section. Returns "missing" if the section is
// gone, "full" if it has no room left, otherwise the new row.
async function createOption(sectionId, { title, info, image_filename }) {
    const { rows } = await pool.query(
        `WITH section AS (
             SELECT s.id, COUNT(o.id) AS options, COALESCE(MAX(o.sort_order), 0) AS last
             FROM followup_sections s LEFT JOIN followup_options o ON o.section_id = s.id
             WHERE s.id = $1
             GROUP BY s.id
         ), inserted AS (
             INSERT INTO followup_options (section_id, title, info, image_filename, sort_order)
             SELECT id, $2, $3, $4, last + 1 FROM section WHERE options < ${MAX_OPTIONS}
             RETURNING id
         )
         SELECT (SELECT COUNT(*) FROM section)::int AS found, (SELECT id FROM inserted) AS id`,
        [sectionId, title, info, image_filename],
    )
    if (!rows[0].found) return "missing"
    return rows[0].id ? { id: rows[0].id } : "full"
}

// Saves new text and the picture: `image` undefined keeps it, null removes it,
// a filename replaces it. Returns { previous, current } picture filenames, or
// undefined if the section or option no longer exists.
async function update(kind, id, { title, info }, image) {
    const table = TABLES[kind]
    const { rows } = await pool.query(
        `WITH previous AS (SELECT id, image_filename FROM ${table} WHERE id = $1 FOR UPDATE)
         UPDATE ${table} AS item
         SET title = $2, info = $3, updated_at = NOW(),
             image_filename = CASE WHEN $5 THEN $4 ELSE previous.image_filename END
         FROM previous
         WHERE item.id = previous.id
         RETURNING previous.image_filename AS previous, item.image_filename AS current`,
        [id, title, info, image ?? null, image !== undefined],
    )
    return rows[0]
}

// Deletes a section with its options. Returns every picture they used (so the
// files can be removed after the delete), or undefined if it no longer exists.
async function removeSection(id) {
    const { rows } = await pool.query(
        `WITH options AS (SELECT image_filename FROM followup_options WHERE section_id = $1),
              deleted AS (DELETE FROM followup_sections WHERE id = $1 RETURNING image_filename)
         SELECT deleted.image_filename, ARRAY(SELECT image_filename FROM options) AS option_images
         FROM deleted`,
        [id],
    )
    return rows[0] && [rows[0].image_filename, ...rows[0].option_images]
}

// Returns the option's picture (so the file can be removed), or undefined
async function removeOption(id) {
    const { rows } = await pool.query("DELETE FROM followup_options WHERE id = $1 RETURNING image_filename", [id])
    return rows[0] && [rows[0].image_filename]
}

// Saves a new display order. ids must list every section (or every option of
// the section) exactly once; returns false if the list changed elsewhere.
async function reorder(kind, ids, sectionId) {
    const table = TABLES[kind]
    const client = await pool.connect()
    try {
        await client.query("BEGIN")
        const existing =
            kind === "option"
                ? await client.query("SELECT id FROM followup_options WHERE section_id = $1 FOR UPDATE", [sectionId])
                : await client.query("SELECT id FROM followup_sections FOR UPDATE")
        if (existing.rows.length !== ids.length || !existing.rows.every((row) => ids.includes(row.id))) {
            await client.query("ROLLBACK")
            return false
        }
        await client.query(
            `UPDATE ${table} AS item SET sort_order = o.n, updated_at = NOW()
             FROM unnest($1::int[]) WITH ORDINALITY AS o(id, n)
             WHERE item.id = o.id`,
            [ids],
        )
        await client.query("COMMIT")
        return true
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {})
        throw error
    } finally {
        client.release()
    }
}

// Turns a client's selection ([{ id, options: [ids] }]) into the answers saved
// on their brief, with titles from the current form and in its order. A section
// with options but none chosen means "not sure, advise me". Returns undefined if
// any chosen section or option no longer exists (the form changed meanwhile).
function buildAnswers(form, selection, note) {
    const sections = []
    for (const section of form) {
        const chosen = selection.find((item) => item.id === section.id)
        if (!chosen) continue
        const options = section.options.filter((option) => chosen.options.includes(option.id))
        if (options.length !== chosen.options.length) return undefined
        sections.push({
            id: section.id,
            title: section.title,
            advise: section.options.length > 0 && options.length === 0,
            options: options.map(({ id, title }) => ({ id, title })),
        })
    }
    return sections.length === selection.length ? { sections, note } : undefined
}

module.exports = {
    MAX_SECTIONS,
    MAX_OPTIONS,
    isIdList,
    findAll,
    createSection,
    createOption,
    update,
    removeSection,
    removeOption,
    reorder,
    buildAnswers,
}
