const pool = require("../config/db")

const create = async ({
    name,
    date_of_birth,
    email,
    phone,
    address,
    city,
    region,
    zip_code,
    background,
    institution,
    screenshot,
}) => {
    const { rows } = await pool.query(
        `INSERT INTO internships
            (name, date_of_birth, email, phone, address, city, region, zip_code, background, institution, screenshot)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
            name,
            date_of_birth,
            email,
            phone,
            address,
            city,
            region,
            zip_code,
            background,
            institution,
            screenshot,
        ],
    )
    return rows[0]
}

const STATUSES = ["new", "reviewed", "contacted"]
const BACKGROUNDS = ["institute", "professional", "enthusiast"]

// Admin list, newest first; optional text search, status and background filters
const findAll = async ({ search = "", status = "", background = "" } = {}) => {
    const where = []
    const params = []
    if (search) {
        params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`)
        where.push(
            `(name ILIKE $${params.length} OR email ILIKE $${params.length}
              OR phone::text ILIKE $${params.length} OR institution ILIKE $${params.length}
              OR city ILIKE $${params.length})`,
        )
    }
    if (status) {
        params.push(status)
        where.push(`status = $${params.length}`)
    }
    if (background) {
        params.push(background)
        where.push(`background = $${params.length}`)
    }
    const { rows } = await pool.query(
        `SELECT id, name, date_of_birth, email, phone::text AS phone, address,
                city, region, zip_code, background, institution, screenshot, status, created_at
         FROM internships
         ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY created_at DESC, id DESC
         LIMIT 500`,
        params,
    )
    return rows
}

const updateStatus = async (id, status) => {
    const { rows } = await pool.query(
        "UPDATE internships SET status = $2 WHERE id = $1 RETURNING id, status",
        [id, status],
    )
    return rows[0]
}

// Returns the deleted row (so its payment file can be removed), or undefined
const remove = async (id) => {
    const { rows } = await pool.query("DELETE FROM internships WHERE id = $1 RETURNING id, screenshot", [id])
    return rows[0]
}

module.exports = { create, findAll, updateStatus, remove, STATUSES, BACKGROUNDS }
