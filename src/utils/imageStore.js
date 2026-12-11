const fs = require("node:fs/promises")
const path = require("node:path")
const { randomUUID } = require("node:crypto")
const sharp = require("sharp")

// Uploaded pictures for one folder: checks a still JPG, PNG or WebP, corrects its
// orientation, strips metadata, fits it within width × height and saves it as
// WebP under a random name. Used for team, blog and follow-up pictures.
function imageStore({ directory, width, height, label }) {
    async function saveImage(buffer) {
        await fs.mkdir(directory, { recursive: true })
        const filename = `${randomUUID()}.webp`
        const destination = path.join(directory, filename)
        try {
            const image = sharp(buffer, { limitInputPixels: 25000000, animated: false, failOn: "error" })
            const metadata = await image.metadata()
            if (!["jpeg", "png", "webp"].includes(metadata.format) || metadata.pages > 1) {
                throw new Error("Unsupported image")
            }
            await image.rotate().resize({ width, height, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toFile(destination)
            return filename
        } catch (error) {
            await fs.unlink(destination).catch(() => {})
            if (error.code && ["EACCES", "ENOSPC", "EROFS"].includes(error.code)) throw error
            const invalid = new Error("Upload a valid, still JPG, PNG, or WebP image (maximum 25 megapixels).")
            invalid.status = 400
            throw invalid
        }
    }
    async function removeImage(filename) {
        if (!/^[a-f0-9-]+\.webp$/.test(filename || "")) return
        try { await fs.unlink(path.join(directory, filename)) } catch (error) {
            if (error.code !== "ENOENT") console.error(`Unable to remove unused ${label} image:`, error.message)
        }
    }
    return { directory, saveImage, removeImage }
}

module.exports = imageStore
