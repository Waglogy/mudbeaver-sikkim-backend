const multer = require("multer")

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"]

// Kept in memory; contents are validated before anything is written to disk
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 20, fieldSize: 2000 },
    fileFilter: (req, file, cb) => {
        if (!TYPES.includes(file.mimetype)) {
            return cb(Object.assign(new Error("Upload a JPG, PNG, WebP image or a PDF."), { status: 400 }))
        }
        cb(null, true)
    },
})

module.exports = {
    single: (field) => (req, res, next) =>
        upload.single(field)(req, res, (error) => {
            if (error instanceof multer.MulterError) {
                error.status = 400
                if (error.code === "LIMIT_FILE_SIZE") error.message = "The file is too large (maximum 10 MB)."
            }
            next(error)
        }),
}
