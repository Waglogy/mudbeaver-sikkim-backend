const pool = require("../config/db")

// Website form submissions shown in the admin panel. Internship applications
// have their own model (they also have a review status).
// Table and column names are fixed here, never taken from the request.
const FORMS = {
    requirements: {
        table: "requirements",
        columns: `id, name, email, phone::text AS phone, address, site_details,
                  area::text AS area, budget::text AS budget, category, services,
                  message, attachments, created_at`,
        order: "created_at",
        search: ["name", "email", "phone::text", "address", "category", "services"],
    },
    appointments: {
        table: "appointments",
        columns: "id, name, email, mobile::text AS mobile, service_type, message, created_at",
        order: "created_at",
        search: ["name", "email", "mobile::text", "service_type"],
    },
    services: {
        table: "service_requests",
        columns: "id, name, email, mobile::text AS mobile, service_type, message, date AS created_at",
        order: "date",
        search: ["name", "email", "mobile::text", "service_type"],
    },
    contacts: {
        table: "contacts",
        columns: "id, name, email, subject, message, date AS created_at",
        order: "date",
        search: ["name", "email", "subject"],
    },
}

const counts = async () => {
    const { rows } = await pool.query(
        `SELECT
            (SELECT COUNT(*) FROM requirements)::int AS requirements,
            (SELECT COUNT(*) FROM appointments)::int AS appointments,
            (SELECT COUNT(*) FROM service_requests)::int AS services,
            (SELECT COUNT(*) FROM contacts)::int AS contacts,
            (SELECT COUNT(*) FROM internships)::int AS internships`,
    )
    return rows[0]
}

// Newest first; optional text search
const findAll = async (form, search = "") => {
    const { table, columns, order, search: fields } = FORMS[form]
    const params = []
    let where = ""
    if (search) {
        params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`)
        where = `WHERE ${fields.map((field) => `${field} ILIKE $1`).join(" OR ")}`
    }
    const { rows } = await pool.query(
        `SELECT ${columns} FROM ${table} ${where} ORDER BY ${order} DESC, id DESC LIMIT 500`,
        params,
    )
    return rows
}

// Returns the deleted row (so its files can be removed), or undefined
const remove = async (form, id) => {
    const { rows } = await pool.query(`DELETE FROM ${FORMS[form].table} WHERE id = $1 RETURNING *`, [id])
    return rows[0]
}

module.exports = { FORMS, counts, findAll, remove }
