const pool = require("../config/db")

const COLUMNS = "id, token, name, email, phone, note, status, answers, attachments, submitted_at, created_at"

const create = async ({ token, name, email, phone, note }) => {
    const { rows } = await pool.query(
        `INSERT INTO client_briefs (token, name, email, phone, note)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${COLUMNS}`,
        [token, name, email, phone, note],
    )
    return rows[0]
}

// Newest first
const findAll = async () => {
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM client_briefs ORDER BY created_at DESC, id DESC LIMIT 500`)
    return rows
}

// What the client sees when they open their link
const findByToken = async (token) => {
    const { rows } = await pool.query("SELECT name, email, phone, status FROM client_briefs WHERE token = $1", [token])
    return rows[0]
}

// Saves the answers only while the brief is still open. Returns the files of
// any earlier (reopened) submission so they can be removed, or undefined if
// the link is unknown or already submitted.
const submit = async (token, answers, attachments) => {
    const { rows } = await pool.query(
        `WITH previous AS (
            SELECT id, attachments FROM client_briefs
            WHERE token = $1 AND status = 'pending'
            FOR UPDATE
         )
         UPDATE client_briefs AS brief
         SET status = 'submitted', answers = $2, attachments = $3, submitted_at = NOW()
         FROM previous
         WHERE brief.id = previous.id
         RETURNING previous.attachments AS previous`,
        [token, JSON.stringify(answers), JSON.stringify(attachments)],
    )
    return rows[0]
}

// Lets the client send the brief again (their current answers stay until they do)
const reopen = async (id) => {
    const { rows } = await pool.query(
        `UPDATE client_briefs SET status = 'pending' WHERE id = $1 RETURNING ${COLUMNS}`,
        [id],
    )
    return rows[0]
}

// Returns the deleted row (so its files can be removed), or undefined
const remove = async (id) => {
    const { rows } = await pool.query("DELETE FROM client_briefs WHERE id = $1 RETURNING attachments", [id])
    return rows[0]
}

module.exports = { create, findAll, findByToken, submit, reopen, remove }
