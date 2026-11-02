const multer = require("multer")

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"]

// Kept in memory; contents are validated before anything is written to disk
const fileFilter = (req, file, cb) => {
    if (!TYPES.includes(file.mimetype)) {
        return cb(Object.assign(new Error("Upload a JPG, PNG, WebP image or a PDF."), { status: 400 }))
    }
    cb(null, true)
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 20, fieldSize: 2000 },
    fileFilter,
})

// Project enquiry: several drawings/photos, and a longer message field
const enquiry = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 15, fields: 20, fieldSize: 20000 },
    fileFilter,
})

const friendly = (next) => (error) => {
    if (error instanceof multer.MulterError) {
        error.status = 400
        if (error.code === "LIMIT_FILE_SIZE") error.message = "The file is too large (maximum 10 MB)."
        if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE")
            error.message = "Too many files. Add up to 5 drawings, 5 site photos and 5 reference images."
    }
    next(error)
}

module.exports = {
    single: (field) => (req, res, next) => upload.single(field)(req, res, friendly(next)),
    // Only parses multipart requests; plain form posts pass straight through
    requirementFiles: (req, res, next) =>
        enquiry.fields([
            { name: "drawings", maxCount: 5 },
            { name: "site_photos", maxCount: 5 },
            { name: "references", maxCount: 5 },
        ])(req, res, friendly(next)),
}
