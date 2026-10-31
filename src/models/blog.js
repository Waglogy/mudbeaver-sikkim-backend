const pool = require("../config/db")
const findAll = async () => {
    const { rows } = await pool.query("SELECT id,title,content,image,created_at,updated_at,seo_title,seo_description FROM blogs ORDER BY created_at DESC,id DESC")
    return rows
}
module.exports = { findAll }
