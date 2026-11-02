const fs = require("node:fs/promises")
const path = require("node:path")
const { randomUUID } = require("node:crypto")
const sharp = require("sharp")

// Drawings, site photos and reference images sent with a project enquiry.
// Personal data: served to admins only.
const directory = path.resolve(process.env.REQUIREMENT_UPLOAD_DIR || path.join(__dirname, "../../uploads/requirements"))
const FILENAME = /^[a-f0-9-]{36}\.(webp|pdf)$/

// Form field -> what it may contain and how many files it takes
const KINDS = {
    drawings: { label: "drawing", max: 5, pdf: true },
    site_photos: { label: "site photo", max: 5, pdf: false },
    references: { label: "reference image", max: 5, pdf: false },
}

const invalid = () => Object.assign(new Error("Upload valid JPG, PNG or WebP images, or PDF drawings (maximum 10 MB each)."), { status: 400 })

async function saveFile(file) {
    await fs.mkdir(directory, { recursive: true })
    const isPdf = file.mimetype === "application/pdf"
    const filename = `${randomUUID()}.${isPdf ? "pdf" : "webp"}`
    const destination = path.join(directory, filename)
    try {
        if (isPdf) {
            if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw invalid()
            await fs.writeFile(destination, file.buffer, { flag: "wx" })
        } else {
            const image = sharp(file.buffer, { limitInputPixels: 60000000, animated: false, failOn: "error" })
            const metadata = await image.metadata()
            if (!["jpeg", "png", "webp"].includes(metadata.format) || metadata.pages > 1) throw invalid()
            // Large enough to read drawing details
            await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toFile(destination)
        }
        return filename
    } catch (error) {
        await fs.unlink(destination).catch(() => {})
        if (error.code && ["EACCES", "ENOSPC", "EROFS"].includes(error.code)) throw error
        throw error.status ? error : invalid()
    }
}

// Saves every uploaded file; if one fails, removes the ones already saved
async function saveAll(filesByField = {}) {
    const saved = []
    try {
        for (const [kind, rule] of Object.entries(KINDS)) {
            for (const file of filesByField[kind] || []) {
                if (!rule.pdf && file.mimetype === "application/pdf")
                    throw Object.assign(new Error(`Each ${rule.label} must be a JPG, PNG or WebP image.`), { status: 400 })
                const filename = await saveFile(file)
                saved.push({
                    kind,
                    file: filename,
                    type: filename.endsWith(".pdf") ? "pdf" : "image",
                    name: String(file.originalname || "").slice(0, 120),
                })
            }
        }
        return saved
    } catch (error) {
        await removeAll(saved)
        throw error
    }
}

async function removeAll(attachments = []) {
    for (const { file } of attachments) {
        if (!FILENAME.test(file || "")) continue
        try { await fs.unlink(path.join(directory, file)) } catch (error) {
            if (error.code !== "ENOENT") console.error("Unable to remove requirement file:", error.message)
        }
    }
}

// Admin view: add the URL each file is served from
function serialize(row) {
    return {
        ...row,
        attachments: (row.attachments || []).map((item) => ({ ...item, url: `/api/admin/requirement-files/${item.file}` })),
    }
}

module.exports = { directory, FILENAME, KINDS, saveAll, removeAll, serialize }
