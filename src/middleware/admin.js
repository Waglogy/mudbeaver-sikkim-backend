const crypto = require("node:crypto")
const pool = require("../config/db")
const { hashPassword, verifyPassword, MAX_LENGTH } = require("../utils/password")

const sessions = new Map()
const attempts = new Map()
const TTL = 8 * 60 * 60 * 1000
const COOKIE = "mb_admin"
const cookieOptions = () => ({ httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/admin" })
// Compared against when the username is unknown, so response time doesn't reveal valid usernames
const dummyHash = hashPassword(crypto.randomBytes(16).toString("hex"))
async function checkCredentials(username, password) {
    if (typeof username !== "string" || typeof password !== "string" || username.length > 64 || password.length > MAX_LENGTH) return null
    const { rows } = await pool.query("SELECT username, password_hash FROM admin_users WHERE username = $1", [username.trim()])
    const valid = await verifyPassword(password, rows[0]?.password_hash || await dummyHash)
    return valid && rows[0] ? rows[0].username : null
}
function token(req) {
    return (req.headers.cookie || "").split(";").map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
}
function prune() {
    const now = Date.now()
    for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key)
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key)
}
function sameOrigin(req, res, next) {
    res.set("Cache-Control", "no-store")
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next()
    const origins = (process.env.CORS_ORIGIN || "http://localhost:3000").split(",").map(value => value.trim())
    if (!origins.includes(req.headers.origin) || req.headers["x-admin-request"] !== "1") {
        return res.status(403).json({ message: "This request must come from the admin panel." })
    }
    next()
}
function requireAdmin(req, res, next) {
    prune()
    const session = sessions.get(token(req))
    if (!session) return res.status(401).json({ message: "Please sign in to continue." })
    req.admin = { username: session.username }
    next()
}
async function login(req, res, next) {
    prune()
    const key = req.ip
    const attempt = attempts.get(key) || { count: 0, expires: Date.now() + 15 * 60 * 1000 }
    if (attempt.count >= 10) return res.status(429).json({ message: "Too many sign-in attempts. Try again in 15 minutes." })
    // Count the attempt before the slow password check so parallel requests can't bypass the limit
    attempt.count++
    if (attempts.size < 10000 || attempts.has(key)) attempts.set(key, attempt)
    let username
    try {
        username = await checkCredentials(req.body?.username, req.body?.password)
    } catch (error) {
        return next(error)
    }
    if (!username) {
        return res.status(401).json({ message: "Incorrect username or password." })
    }
    attempts.delete(key)
    sessions.delete(token(req))
    if (sessions.size >= 1000) return res.status(503).json({ message: "Please try again later." })
    const value = crypto.randomBytes(32).toString("hex")
    sessions.set(value, { username, expires: Date.now() + TTL })
    res.cookie(COOKIE, value, { ...cookieOptions(), maxAge: TTL })
    res.json({ username })
}
function logout(req, res) {
    sessions.delete(token(req))
    res.clearCookie(COOKIE, cookieOptions())
    res.json({ message: "Signed out." })
}
module.exports = { sameOrigin, requireAdmin, login, logout }
