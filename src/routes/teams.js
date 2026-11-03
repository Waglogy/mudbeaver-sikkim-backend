const express = require("express")
const multer = require("multer")
const pool = require("../config/db")
const { directory, saveImage, removeImage, serialize } = require("../utils/teamImages")
const { sameOrigin, requireAdmin, login, logout } = require("../middleware/admin")
const router = express.Router()
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 6, fieldSize: 12000, parts: 7 },
    fileFilter(req, file, done) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
            return done(Object.assign(new Error("Choose a JPG, PNG, or WebP photo."), { status: 400 }))
        }
        done(null, true)
    },
}).single("image")
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
const validateId = (req, res, next) => {
    if (!/^[1-9]\d{0,9}$/.test(req.params.id) || Number(req.params.id) > 2147483647) return res.status(400).json({ message: "Invalid member ID." })
    next()
}
function fields(body) {
    const text = (key, max, required = false) => {
        if (typeof body[key] !== "string" || body[key].trim().length > max || (required && !body[key].trim())) {
            throw Object.assign(new Error(`Enter a valid ${key} (maximum ${max} characters).`), { status: 400 })
        }
        return body[key].trim()
    }
    const name = text("name", 120, true)
    const role = text("role", 160, true)
    const bio = text("bio", 5000)
    const order = Number(body.sort_order)
    if (typeof body.sort_order !== "string" || !/^\d{1,5}$/.test(body.sort_order) || !Number.isInteger(order)) throw Object.assign(new Error("Display order must be a whole number from 0 to 99999."), { status: 400 })
    if (!["true", "false"].includes(body.featured)) throw Object.assign(new Error("Choose homepage visibility."), { status: 400 })
    return [name, role, bio, order, body.featured === "true"]
}
router.get("/teams", asyncRoute(async (req, res) => {
    const featured = req.query.featured === "true"
    const result = await pool.query(`SELECT * FROM team_members ${featured ? "WHERE featured = TRUE" : ""} ORDER BY sort_order, id`)
    res.set("Cache-Control", "no-store").json(result.rows.map(serialize))
}))
router.use("/team-images", express.static(directory, { dotfiles: "deny", index: false, immutable: true, maxAge: "1y", setHeaders(res) { res.set("X-Content-Type-Options", "nosniff") } }))
router.use("/admin", sameOrigin)
router.post("/admin/login", express.json({ limit: "4kb" }), login)
router.post("/admin/logout", logout)
router.use("/admin", requireAdmin)
router.get("/admin/session", (req, res) => res.json({ username: req.admin.username }))
router.get("/admin/teams", asyncRoute(async (req, res) => {
    const { rows } = await pool.query("SELECT * FROM team_members ORDER BY sort_order, id")
    res.json(rows.map(serialize))
}))
router.post("/admin/teams", upload, asyncRoute(async (req, res) => {
    const values = fields(req.body)
    if (!req.file) return res.status(400).json({ message: "Choose a team photo." })
    const filename = await saveImage(req.file.buffer)
    try {
        const { rows } = await pool.query("INSERT INTO team_members (name, role, bio, sort_order, featured, image_filename) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *", [...values, filename])
        res.status(201).json(serialize(rows[0]))
    } catch (error) { await removeImage(filename); throw error }
}))
// Saves the order set by dragging in the admin list; must come before /:id
router.put("/admin/teams/order", express.json({ limit: "16kb" }), asyncRoute(async (req, res) => {
    const ids = req.body?.ids
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(id => Number.isInteger(id) && id > 0 && id <= 2147483647) || new Set(ids).size !== ids.length)
        return res.status(400).json({ message: "Send the full list of members in their new order." })
    const client = await pool.connect()
    try {
        await client.query("BEGIN")
        const existing = await client.query("SELECT id FROM team_members FOR UPDATE")
        if (existing.rows.length !== ids.length || !existing.rows.every(row => ids.includes(row.id))) {
            await client.query("ROLLBACK")
            return res.status(409).json({ message: "The team list changed elsewhere. Refresh and try again." })
        }
        await client.query("UPDATE team_members t SET sort_order = o.position, updated_at = NOW() FROM unnest($1::int[]) WITH ORDINALITY AS o(id, position) WHERE t.id = o.id", [ids])
        await client.query("COMMIT")
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {})
        throw error
    } finally { client.release() }
    const { rows } = await pool.query("SELECT * FROM team_members ORDER BY sort_order, id")
    res.json(rows.map(serialize))
}))
router.put("/admin/teams/:id", validateId, upload, asyncRoute(async (req, res) => {
    const values = fields(req.body)
    const client = await pool.connect()
    let filename, previous
    try {
        await client.query("BEGIN")
        const existing = await client.query("SELECT * FROM team_members WHERE id=$1 FOR UPDATE", [req.params.id])
        if (!existing.rows[0]) {
            await client.query("ROLLBACK")
            return res.status(404).json({ message: "This member no longer exists. Refresh the list." })
        }
        previous = existing.rows[0].image_filename
        filename = req.file ? await saveImage(req.file.buffer) : previous
        const { rows } = await client.query("UPDATE team_members SET name=$1, role=$2, bio=$3, sort_order=$4, featured=$5, image_filename=$6, updated_at=NOW() WHERE id=$7 RETURNING *", [...values, filename, req.params.id])
        await client.query("COMMIT")
        if (filename !== previous) await removeImage(previous)
        res.json(serialize(rows[0]))
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {})
        if (filename && filename !== previous) await removeImage(filename)
        throw error
    } finally { client.release() }
}))
router.delete("/admin/teams/:id", validateId, asyncRoute(async (req, res) => {
    const { rows } = await pool.query("DELETE FROM team_members WHERE id=$1 RETURNING image_filename", [req.params.id])
    if (!rows[0]) return res.status(404).json({ message: "This member no longer exists." })
    await removeImage(rows[0].image_filename)
    res.json({ message: "Team member deleted." })
}))
router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) return res.status(400).json({ message: error.code === "LIMIT_FILE_SIZE" ? "Photos must be 8 MB or smaller." : "Upload one photo and the member details only." })
    next(error)
})
module.exports = router
