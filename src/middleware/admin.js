const crypto = require("node:crypto")

const sessions = new Map()
const attempts = new Map()
const TTL = 8 * 60 * 60 * 1000
const COOKIE = "mb_admin"
const cookieOptions = () => ({ httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/admin" })
function configured() {
    return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD?.length >= 16)
}
function equal(a, b) {
    const digest = value => crypto.createHash("sha256").update(String(value || "")).digest()
    return crypto.timingSafeEqual(digest(a), digest(b))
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
    if (!configured()) return res.status(503).json({ message: "Set ADMIN_USERNAME and ADMIN_PASSWORD (at least 16 characters) on the server." })
    const session = sessions.get(token(req))
    if (!session) return res.status(401).json({ message: "Please sign in to continue." })
    next()
}
function login(req, res) {
    prune()
    if (!configured()) return res.status(503).json({ message: "Set ADMIN_USERNAME and ADMIN_PASSWORD (at least 16 characters) on the server." })
    const key = req.ip
    const attempt = attempts.get(key) || { count: 0, expires: Date.now() + 15 * 60 * 1000 }
    if (attempt.count >= 10) return res.status(429).json({ message: "Too many sign-in attempts. Try again in 15 minutes." })
    if (!equal(req.body.username, process.env.ADMIN_USERNAME) || !equal(req.body.password, process.env.ADMIN_PASSWORD)) {
        attempt.count++
        if (attempts.size < 10000 || attempts.has(key)) attempts.set(key, attempt)
        return res.status(401).json({ message: "Incorrect username or password." })
    }
    attempts.delete(key)
    sessions.delete(token(req))
    if (sessions.size >= 1000) return res.status(503).json({ message: "Please try again later." })
    const value = crypto.randomBytes(32).toString("hex")
    sessions.set(value, { expires: Date.now() + TTL })
    res.cookie(COOKIE, value, { ...cookieOptions(), maxAge: TTL })
    res.json({ username: process.env.ADMIN_USERNAME })
}
function logout(req, res) {
    sessions.delete(token(req))
    res.clearCookie(COOKIE, cookieOptions())
    res.json({ message: "Signed out." })
}
module.exports = { sameOrigin, requireAdmin, login, logout }
