const pool = require("../config/db")

const create = async ({
    name,
    email,
    address,
    phone,
    site_details,
    area,
    budget,
    category,
    services,
    message,
}) => {
    const { rows } = await pool.query(
        `INSERT INTO requirements
            (name, email, address, phone, site_details, area, budget, category, services, message)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
            name,
            email,
            address,
            phone,
            site_details,
            area,
            budget,
            category,
            services,
            message,
        ],
    )
    return rows[0]
}

module.exports = { create }
