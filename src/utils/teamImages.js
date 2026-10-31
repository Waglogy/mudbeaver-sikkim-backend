const fs = require("node:fs/promises")
const path = require("node:path")
const { randomUUID } = require("node:crypto")
const sharp = require("sharp")

const directory = path.resolve(process.env.TEAM_UPLOAD_DIR || path.join(__dirname, "../../uploads/teams"))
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
        await image.rotate().resize({ width: 1200, height: 1500, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toFile(destination)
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
        if (error.code !== "ENOENT") console.error("Unable to remove unused team image:", error.message)
    }
}
function serialize(row) {
    const { image_filename, ...member } = row
    return { ...member, image_url: `/api/team-images/${image_filename}` }
}
module.exports = { directory, saveImage, removeImage, serialize }
