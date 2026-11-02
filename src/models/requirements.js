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
    attachments = [],
}) => {
    const { rows } = await pool.query(
        `INSERT INTO requirements
            (name, email, address, phone, site_details, area, budget, category, services, message, attachments)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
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
            JSON.stringify(attachments),
        ],
    )
    return rows[0]
}

module.exports = { create }
