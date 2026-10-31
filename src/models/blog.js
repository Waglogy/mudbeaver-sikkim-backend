const pool = require("../config/db")

const findAll = async () => {
    const { rows } = await pool.query(
        `SELECT id, title, content, image, image_id AS "imageId",
                created_at AS "createdAt", updated_at AS "updatedAt"
         FROM blogs
         ORDER BY id`,
    )
    return rows
}

module.exports = { findAll }
