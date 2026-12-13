const express = require("express")
const multer = require("multer")
const form = require("../models/followupForm")
const { directory, saveImage, removeImage, serialize } = require("../utils/followupImages")
const { sameOrigin, requireAdmin } = require("../middleware/admin")
const { validId } = require("../controllers/submissions")

// Admin: the design follow-up form (sections, their options and pictures) that
// clients fill in from their follow-up link. Every change returns the whole form.
const router = express.Router()
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 3, fieldSize: 8000, parts: 4 },
    fileFilter(req, file, done) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
            return done(Object.assign(new Error("Choose a JPG, PNG, or WebP picture."), { status: 400 }))
        }
        done(null, true)
    },
}).single("image")
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
const httpError = (status, message) => Object.assign(new Error(message), { status })
const validateId = (req, res, next) =>
    validId(req.params.id) ? next() : res.status(400).json({ message: "Invalid ID." })

function fields(body) {
    const title = typeof body.title === "string" ? body.title.trim() : ""
    const info = typeof body.info === "string" ? body.info.trim() : ""
    if (!title || title.length > 120) throw httpError(400, "Enter a title of 1 to 120 characters.")
    if (info.length > 1500) throw httpError(400, "Keep the summary to 1,500 characters or fewer.")
    return { title, info }
}

const sendForm = async (res, status = 200) => res.status(status).json(serialize(await form.findAll()))

// Saves an uploaded picture before the database write and removes it again if
// the write fails, so no unused files are left behind
async function withImage(req, write) {
    const filename = req.file ? await saveImage(req.file.buffer) : null
    try {
        return await write(filename)
    } catch (error) {
        await removeImage(filename)
        throw error
    }
}

// Edits a section or option; a new picture replaces the old one, and
// remove_image=true drops it. The old file is removed after the database update.
async function edit(req, kind) {
    const values = fields(req.body)
    const result = await withImage(req, async (filename) => {
        const image = filename ?? (req.body.remove_image === "true" ? null : undefined)
        const changed = await form.update(kind, Number(req.params.id), values, image)
        if (!changed) throw httpError(404, `This ${kind} no longer exists. Refresh the form.`)
        return changed
    })
    if (result.previous !== result.current) await removeImage(result.previous)
}

async function saveOrder(req, res, kind, sectionId) {
    const ids = req.body?.ids
    const max = kind === "option" ? form.MAX_OPTIONS : form.MAX_SECTIONS
    if (!form.isIdList(ids) || !ids.length || ids.length > max)
        return res.status(400).json({ message: "Send the full list in its new order." })
    if (!(await form.reorder(kind, ids, sectionId)))
        return res.status(409).json({ message: "The form changed elsewhere. Refresh and try again." })
    await sendForm(res)
}

router.use(
    "/followup-images",
    express.static(directory, {
        dotfiles: "deny",
        index: false,
        immutable: true,
        maxAge: "1y",
        setHeaders(res) {
            res.set("X-Content-Type-Options", "nosniff")
        },
    }),
)

router.use("/admin/followup", sameOrigin, requireAdmin)

router.get("/admin/followup", asyncRoute(async (req, res) => sendForm(res)))

router.post(
    "/admin/followup/sections",
    upload,
    asyncRoute(async (req, res) => {
        const values = fields(req.body)
        await withImage(req, async (image_filename) => {
            if (!(await form.createSection({ ...values, image_filename })))
                throw httpError(400, `The form can have up to ${form.MAX_SECTIONS} sections.`)
        })
        await sendForm(res, 201)
    }),
)

// Must come before /sections/:id
router.put(
    "/admin/followup/sections/order",
    asyncRoute(async (req, res) => saveOrder(req, res, "section")),
)

router.put(
    "/admin/followup/sections/:id",
    validateId,
    upload,
    asyncRoute(async (req, res) => {
        await edit(req, "section")
        await sendForm(res)
    }),
)

router.delete(
    "/admin/followup/sections/:id",
    validateId,
    asyncRoute(async (req, res) => {
        const images = await form.removeSection(Number(req.params.id))
        if (!images) return res.status(404).json({ message: "This section no longer exists." })
        await Promise.all(images.map(removeImage))
        await sendForm(res)
    }),
)

router.post(
    "/admin/followup/sections/:id/options",
    validateId,
    upload,
    asyncRoute(async (req, res) => {
        const values = fields(req.body)
        await withImage(req, async (image_filename) => {
            const created = await form.createOption(Number(req.params.id), { ...values, image_filename })
            if (created === "missing") throw httpError(404, "This section no longer exists. Refresh the form.")
            if (created === "full") throw httpError(400, `A section can have up to ${form.MAX_OPTIONS} options.`)
        })
        await sendForm(res, 201)
    }),
)

router.put(
    "/admin/followup/sections/:id/options/order",
    validateId,
    asyncRoute(async (req, res) => saveOrder(req, res, "option", Number(req.params.id))),
)

router.put(
    "/admin/followup/options/:id",
    validateId,
    upload,
    asyncRoute(async (req, res) => {
        await edit(req, "option")
        await sendForm(res)
    }),
)

router.delete(
    "/admin/followup/options/:id",
    validateId,
    asyncRoute(async (req, res) => {
        const images = await form.removeOption(Number(req.params.id))
        if (!images) return res.status(404).json({ message: "This option no longer exists." })
        await Promise.all(images.map(removeImage))
        await sendForm(res)
    }),
)

router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError)
        return res.status(400).json({
            message:
                error.code === "LIMIT_FILE_SIZE"
                    ? "Pictures must be 8 MB or smaller."
                    : "Upload one picture with the title and summary only.",
        })
    next(error)
})

module.exports = router
