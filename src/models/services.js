const pool = require("../config/db")

const create = async ({ name, email, mobile, service_type, message }) => {
    const { rows } = await pool.query(
        `INSERT INTO service_requests (name, email, mobile, service_type, message)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [name, email, mobile, service_type, message],
    )
    return rows[0]
}

module.exports = { create }
