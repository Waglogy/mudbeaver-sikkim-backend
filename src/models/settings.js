const pool = require("../config/db")

const get = async (key, fallback) => {
    const { rows } = await pool.query(
        "SELECT value FROM site_settings WHERE key = $1",
        [key],
    )
    return rows.length ? rows[0].value : fallback
}

const set = async (key, value) => {
    const { rows } = await pool.query(
        `INSERT INTO site_settings (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
         RETURNING value, updated_at`,
        [key, JSON.stringify(value)],
    )
    return rows[0]
}

const isInternshipOpen = async () => (await get("internship_open", true)) === true

// Training fee (rupees) per applicant background
const DEFAULT_FEES = { institute: 5000, professional: 17000, enthusiast: 17000 }
const getInternshipFees = async () => ({ ...DEFAULT_FEES, ...(await get("internship_fees", {})) })

module.exports = { get, set, isInternshipOpen, getInternshipFees, DEFAULT_FEES }
