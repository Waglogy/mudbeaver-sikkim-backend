const pool = require("../config/db")

const create = async ({ name, email, subject, message }) => {
    const { rows } = await pool.query(
        `INSERT INTO contacts (name, email, subject, message)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name, email, subject, message],
    )
    return rows[0]
}

module.exports = { create }
