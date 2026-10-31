const express = require("express")
const multer = require("multer")
const pool = require("../config/db")
const { sameOrigin, requireAdmin } = require("../middleware/admin")
const { directory, saveImage, removeImage, removeUrls } = require("../utils/blogImages")
const router = express.Router()
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 5, fields: 5, fieldSize: 125000, parts: 11 },
    fileFilter(req, file, done) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return done(Object.assign(new Error("Choose JPG, PNG, or WebP photos."), { status: 400 }))
        done(null, true)
    },
}).array("images", 5)
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
const invalid = message => Object.assign(new Error(message), { status: 400 })
const validateId = (req, res, next) => {
    if (!/^[1-9]\d{0,9}$/.test(req.params.id) || Number(req.params.id) > 2147483647) return res.status(400).json({ message: "Invalid blog ID." })
    next()
}
function fields(body) {
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 200) throw invalid("Enter a title of 1 to 200 characters.")
    if (typeof body.content !== "string" || !body.content.trim() || body.content.trim().length > 30000) throw invalid("Enter article content of 1 to 30,000 characters.")
    let retained
    try { retained = JSON.parse(body.retained_images || "[]") } catch { throw invalid("Invalid photo selection. Refresh and try again.") }
    if (!Array.isArray(retained) || retained.some(value => typeof value !== "string") || new Set(retained).size !== retained.length || retained.length > 5) throw invalid("Choose up to five photos.")
    const seoTitle = body.seo_title === undefined ? "" : body.seo_title
    const seoDescription = body.seo_description === undefined ? "" : body.seo_description
    if (typeof seoTitle !== "string" || seoTitle.trim().length > 120) throw invalid("Search title must be 120 characters or fewer.")
    if (typeof seoDescription !== "string" || seoDescription.trim().length > 200) throw invalid("Search description must be 200 characters or fewer.")
    return { title: body.title.trim(), content: body.content.trim(), retained, seoTitle: seoTitle.trim(), seoDescription: seoDescription.trim() }
}
router.get("/blogs/:id", validateId, asyncRoute(async (req, res) => {
    const { rows } = await pool.query("SELECT id,title,content,image,created_at,updated_at,seo_title,seo_description FROM blogs WHERE id=$1", [req.params.id])
    if (!rows[0]) return res.status(404).json({ message: "Article not found." })
    res.set("Cache-Control", "no-store").json(rows[0])
}))
router.use("/blog-images", express.static(directory, { dotfiles: "deny", index: false, immutable: true, maxAge: "1y", setHeaders(res) { res.set("X-Content-Type-Options", "nosniff") } }))
router.use("/admin/blogs", sameOrigin, requireAdmin)
router.get("/admin/blogs", asyncRoute(async (req, res) => {
    const { rows } = await pool.query("SELECT id, title, content, image, created_at, updated_at, seo_title, seo_description FROM blogs ORDER BY created_at DESC, id DESC")
    res.set("Cache-Control", "no-store").json(rows)
}))
router.post("/admin/blogs", upload, asyncRoute(async (req, res) => {
    const { title, content, retained, seoTitle, seoDescription } = fields(req.body)
    if (retained.length) throw invalid("New posts can only use newly uploaded photos.")
    const saved = []
    try {
        for (const file of req.files || []) saved.push(await saveImage(file.buffer))
        const images = saved.map(name => `/api/blog-images/${name}`)
        const { rows } = await pool.query("INSERT INTO blogs (title, content, image, seo_title, seo_description) VALUES ($1,$2,$3,$4,$5) RETURNING id,title,content,image,created_at,updated_at,seo_title,seo_description", [title, content, images, seoTitle, seoDescription])
        res.status(201).json(rows[0])
    } catch (error) { await Promise.all(saved.map(removeImage)); throw error }
}))
router.put("/admin/blogs/:id", validateId, upload, asyncRoute(async (req, res) => {
    const { title, content, retained, seoTitle, seoDescription } = fields(req.body)
    if (retained.length + (req.files?.length || 0) > 5) throw invalid("A post can have up to five photos. Remove a photo before adding more.")
    const client = await pool.connect()
    const saved = []
    let previous = []
    let committed = false
    try {
        await client.query("BEGIN")
        const existing = await client.query("SELECT image FROM blogs WHERE id=$1 FOR UPDATE", [req.params.id])
        if (!existing.rows[0]) {
            await client.query("ROLLBACK")
            return res.status(404).json({ message: "This blog no longer exists. Refresh the list." })
        }
        previous = existing.rows[0].image
        if (retained.some(url => !previous.includes(url))) throw invalid("A selected photo no longer belongs to this post. Refresh and try again.")
        for (const file of req.files || []) saved.push(await saveImage(file.buffer))
        const images = [...retained, ...saved.map(name => `/api/blog-images/${name}`)]
        const { rows } = await client.query("UPDATE blogs SET title=$1,content=$2,image=$3,seo_title=$4,seo_description=$5,updated_at=NOW() WHERE id=$6 RETURNING id,title,content,image,created_at,updated_at,seo_title,seo_description", [title, content, images, seoTitle, seoDescription, req.params.id])
        await client.query("COMMIT")
        committed = true
        await removeUrls(previous.filter(url => !retained.includes(url)))
        res.json(rows[0])
    } catch (error) {
        if (!committed) { await client.query("ROLLBACK").catch(() => {}); await Promise.all(saved.map(removeImage)) }
        throw error
    } finally { client.release() }
}))
router.delete("/admin/blogs/:id", validateId, asyncRoute(async (req, res) => {
    const { rows } = await pool.query("DELETE FROM blogs WHERE id=$1 RETURNING image", [req.params.id])
    if (!rows[0]) return res.status(404).json({ message: "This blog no longer exists." })
    await removeUrls(rows[0].image)
    res.json({ message: "Blog deleted." })
}))
router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) return res.status(400).json({ message: error.code === "LIMIT_FILE_SIZE" ? "Each photo must be 8 MB or smaller." : "Upload up to five photos with the title and article content." })
    next(error)
})
module.exports = router
