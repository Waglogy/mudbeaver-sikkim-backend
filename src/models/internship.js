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
    institution,
    screenshot,
}) => {
    const { rows } = await pool.query(
        `INSERT INTO internships
            (name, date_of_birth, email, phone, address, city, region, zip_code, institution, screenshot)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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
            institution,
            screenshot,
        ],
    )
    return rows[0]
}

const findAll = async () => {
    const { rows } = await pool.query(
        `SELECT id, name, date_of_birth, email, phone::text AS phone, address,
                city, region, zip_code, institution, screenshot
         FROM internships
         ORDER BY id`,
    )
    return rows
}

module.exports = { create, findAll }
