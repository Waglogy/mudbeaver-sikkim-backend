const pool = require("../config/db")

const FIELDS = ["name", "date_of_birth", "email", "phone", "address", "city", "region", "zip_code", "background", "background_label", "institution", "fee_option", "fee_option_label", "amount", "razorpay_order_id"]

// Saves an application awaiting payment. An applicant retrying payment reuses
// their unpaid application from the last day instead of adding another one.
const createPending = async (data) => {
    const values = FIELDS.map((field) => data[field])
    const { rows } = await pool.query(
        `WITH previous AS (
             SELECT id FROM internships
             WHERE email = $3 AND payment_status = 'pending' AND created_at > NOW() - INTERVAL '1 day'
             ORDER BY created_at DESC LIMIT 1
         ), updated AS (
             UPDATE internships SET (${FIELDS.join(", ")}) = (${FIELDS.map((_, i) => `$${i + 1}`).join(", ")})
             WHERE id = (SELECT id FROM previous)
             RETURNING id
         ), inserted AS (
             INSERT INTO internships (${FIELDS.join(", ")}, payment_status)
             SELECT ${FIELDS.map((_, i) => `$${i + 1}`).join(", ")}, 'pending'
             WHERE NOT EXISTS (SELECT 1 FROM updated)
             RETURNING id
         )
         SELECT id FROM updated UNION ALL SELECT id FROM inserted`,
        values,
    )
    return rows[0]
}

// Marks the application for this Razorpay order as paid. Returns the row the
// first time (so a confirmation email is sent once), otherwise undefined.
// A retry replaces the pending row's order ID, so a payment that completes on an
// earlier order falls back to the applicant's pending row of the same email and amount.
const markPaid = async (orderId, paymentId, { email = null, amount = null } = {}) => {
    const { rows } = await pool.query(
        `UPDATE internships SET payment_status = 'paid', razorpay_order_id = $1, razorpay_payment_id = $2, paid_at = NOW()
         WHERE id = (
             SELECT id FROM internships
             WHERE payment_status = 'pending'
               AND (razorpay_order_id = $1 OR (email = $3 AND amount = $4))
             ORDER BY (razorpay_order_id = $1) DESC, created_at DESC
             LIMIT 1
         )
         AND NOT EXISTS (SELECT 1 FROM internships WHERE razorpay_order_id = $1 AND payment_status = 'paid')
         RETURNING id, name, email, amount, background_label, fee_option_label`,
        [orderId, paymentId, email, amount],
    )
    return rows[0]
}

const findByOrder = async (orderId) => {
    const { rows } = await pool.query(
        "SELECT id, payment_status FROM internships WHERE razorpay_order_id = $1",
        [orderId],
    )
    return rows[0]
}

const STATUSES = ["new", "reviewed", "contacted"]
const PAYMENT_STATUSES = ["paid", "pending", "screenshot"]

// Admin list, newest first; optional text search, status, background and payment filters
const findAll = async ({ search = "", status = "", background = "", payment = "" } = {}) => {
    const where = []
    const params = []
    if (search) {
        params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`)
        where.push(
            `(name ILIKE $${params.length} OR email ILIKE $${params.length}
              OR phone::text ILIKE $${params.length} OR institution ILIKE $${params.length}
              OR city ILIKE $${params.length} OR razorpay_payment_id ILIKE $${params.length})`,
        )
    }
    if (status) {
        params.push(status)
        where.push(`status = $${params.length}`)
    }
    if (background) {
        params.push(background)
        where.push(`background = $${params.length}`)
    }
    if (payment) {
        params.push(payment)
        where.push(`payment_status = $${params.length}`)
    }
    const { rows } = await pool.query(
        `SELECT id, name, date_of_birth, email, phone::text AS phone, address,
                city, region, zip_code, background, background_label, institution, fee_option_label, screenshot, status,
                payment_status, amount, razorpay_payment_id, paid_at, created_at
         FROM internships
         ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY created_at DESC, id DESC
         LIMIT 500`,
        params,
    )
    return rows
}

// Admin payments report: online (Razorpay) payments, newest first.
// from/to are YYYY-MM-DD dates (inclusive, Indian time) on the payment date,
// or on the application date for pending payments.
const findPayments = async ({ search = "", payment = "", from = "", to = "" } = {}) => {
    const where = ["payment_status IN ('paid', 'pending')"]
    const params = []
    const day = "(COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Kolkata')::date"
    if (search) {
        params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`)
        const p = `$${params.length}`
        where.push(`(name ILIKE ${p} OR email ILIKE ${p} OR phone::text ILIKE ${p} OR institution ILIKE ${p}
                     OR razorpay_payment_id ILIKE ${p} OR razorpay_order_id ILIKE ${p})`)
    }
    if (payment) {
        params.push(payment)
        where.push(`payment_status = $${params.length}`)
    }
    if (from) {
        params.push(from)
        where.push(`${day} >= $${params.length}::date`)
    }
    if (to) {
        params.push(to)
        where.push(`${day} <= $${params.length}::date`)
    }
    const { rows } = await pool.query(
        `SELECT id, name, email, phone::text AS phone, city, region, background, background_label, institution, fee_option_label,
                amount, payment_status, razorpay_order_id, razorpay_payment_id, paid_at, created_at
         FROM internships
         WHERE ${where.join(" AND ")}
         ORDER BY COALESCE(paid_at, created_at) DESC, id DESC
         LIMIT 5000`,
        params,
    )
    return rows
}

const updateStatus = async (id, status) => {
    const { rows } = await pool.query(
        "UPDATE internships SET status = $2 WHERE id = $1 RETURNING id, status",
        [id, status],
    )
    return rows[0]
}

// Returns the deleted row (so its payment file can be removed), or undefined
const remove = async (id) => {
    const { rows } = await pool.query("DELETE FROM internships WHERE id = $1 RETURNING id, screenshot", [id])
    return rows[0]
}

module.exports = { createPending, markPaid, findByOrder, findAll, findPayments, updateStatus, remove, STATUSES, PAYMENT_STATUSES }
