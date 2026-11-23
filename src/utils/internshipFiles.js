const fs = require("node:fs/promises")
const path = require("node:path")
const { randomUUID } = require("node:crypto")
const sharp = require("sharp")

// Payment screenshots / receipts. Personal data: served to admins only.
const directory = path.resolve(process.env.INTERNSHIP_UPLOAD_DIR || path.join(__dirname, "../../uploads/internships"))
const FILENAME = /^[a-f0-9-]{36}\.(webp|pdf)$/

const invalid = () => Object.assign(new Error("Upload a valid JPG, PNG, WebP image or PDF (maximum 10 MB)."), { status: 400 })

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
            const image = sharp(file.buffer, { limitInputPixels: 40000000, animated: false, failOn: "error" })
            const metadata = await image.metadata()
            if (!["jpeg", "png", "webp"].includes(metadata.format) || metadata.pages > 1) throw invalid()
            // Tall limit keeps full-length phone screenshots readable
            await image.rotate().resize({ width: 1600, height: 4000, fit: "inside", withoutEnlargement: true }).webp({ quality: 90 }).toFile(destination)
        }
        return filename
    } catch (error) {
        await fs.unlink(destination).catch(() => {})
        if (error.code && ["EACCES", "ENOSPC", "EROFS"].includes(error.code)) throw error
        throw error.status ? error : invalid()
    }
}

async function removeFile(filename) {
    if (!FILENAME.test(filename || "")) return
    try { await fs.unlink(path.join(directory, filename)) } catch (error) {
        if (error.code !== "ENOENT") console.error("Unable to remove internship file:", error.message)
    }
}

// Older rows hold full Cloudinary URLs; newer rows hold a local filename
function serialize(row) {
    const value = row.screenshot || ""
    // Razorpay applications have no screenshot
    if (!value) return { ...row, screenshot: null, screenshot_type: null }
    if (!FILENAME.test(value)) return { ...row, screenshot_type: /\.pdf($|\?)/i.test(value) ? "pdf" : "image" }
    return {
        ...row,
        screenshot: `/api/admin/internship-files/${value}`,
        screenshot_type: value.endsWith(".pdf") ? "pdf" : "image",
    }
}

module.exports = { directory, FILENAME, saveFile, removeFile, serialize }
