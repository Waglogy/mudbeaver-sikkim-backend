const crypto = require("node:crypto")
const pool = require("../config/db")

const CODE_TTL_MINUTES = 10
const MAX_ATTEMPTS = 5
// How long a verified email stays valid for submitting the application
const TOKEN_TTL_HOURS = 2

const hash = (value) => crypto.createHash("sha256").update(value).digest("hex")

// Sends allowed per email: one a minute, five an hour
const recentSends = async (email) => {
    const { rows } = await pool.query(
        `SELECT COUNT(*)::int AS hour,
                COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 minute')::int AS minute
         FROM email_otps WHERE email = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
        [email],
    )
    return rows[0]
}

// Returns the plain code to email (only its hash is stored) and the row id
const create = async (email) => {
    const code = crypto.randomInt(0, 1000000).toString().padStart(6, "0")
    const { rows } = await pool.query(
        `INSERT INTO email_otps (email, code_hash, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '${CODE_TTL_MINUTES} minutes')
         RETURNING id`,
        [email, hash(`${email}:${code}`)],
    )
    return { id: rows[0].id, code }
}

// Drops a code that couldn't be emailed, so it doesn't count towards the send limits
const remove = (id) => pool.query("DELETE FROM email_otps WHERE id = $1", [id])

// Checks the latest code for the email. Returns a token on success, or an error message.
const verify = async (email, code) => {
    const { rows } = await pool.query(
        `UPDATE email_otps SET attempts = attempts + 1
         WHERE id = (SELECT id FROM email_otps WHERE email = $1 ORDER BY created_at DESC LIMIT 1)
           AND verified_at IS NULL
         RETURNING id, code_hash, attempts, expires_at < NOW() AS expired`,
        [email],
    )
    const row = rows[0]
    if (!row) return { error: "Request a new code first." }
    if (row.expired) return { error: "This code has expired. Request a new one." }
    if (row.attempts > MAX_ATTEMPTS) return { error: "Too many wrong attempts. Request a new code." }
    const expected = Buffer.from(row.code_hash)
    const received = Buffer.from(hash(`${email}:${code}`))
    if (!crypto.timingSafeEqual(expected, received)) return { error: "That code is not correct." }
    const token = crypto.randomBytes(32).toString("hex")
    await pool.query("UPDATE email_otps SET verified_at = NOW(), token_hash = $2 WHERE id = $1", [row.id, hash(token)])
    return { token }
}

const isVerified = async (email, token) => {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return false
    const { rowCount } = await pool.query(
        `SELECT 1 FROM email_otps
         WHERE token_hash = $1 AND email = $2 AND verified_at > NOW() - INTERVAL '${TOKEN_TTL_HOURS} hours'`,
        [hash(token), email],
    )
    return rowCount > 0
}

module.exports = { recentSends, create, remove, verify, isVerified, CODE_TTL_MINUTES }
