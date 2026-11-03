const multer = require("multer")

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"]
// Browsers report AutoCAD drawings under many types (often none), so also go by extension
const DWG_TYPES = ["", "application/octet-stream", "application/acad", "application/x-acad", "application/autocad_dwg", "application/dwg", "application/x-dwg", "application/x-autocad", "image/vnd.dwg", "image/x-dwg", "drawing/dwg"]
const isDwg = (file) => /\.dwg$/i.test(file.originalname || "") && DWG_TYPES.includes(file.mimetype || "")

// Kept in memory; contents are validated before anything is written to disk
const fileFilter = (req, file, cb) => {
    if (!TYPES.includes(file.mimetype) && !isDwg(file)) {
        return cb(Object.assign(new Error("Upload a JPG, PNG, WebP image, a PDF or a DWG drawing."), { status: 400 }))
    }
    cb(null, true)
}

// Single uploads (internship payment receipt) take no DWG files
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 20, fieldSize: 2000 },
    fileFilter: (req, file, cb) =>
        TYPES.includes(file.mimetype) ? cb(null, true) : cb(Object.assign(new Error("Upload a JPG, PNG, WebP image or a PDF."), { status: 400 })),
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
    isDwg,
    single: (field) => (req, res, next) => upload.single(field)(req, res, friendly(next)),
    // Only parses multipart requests; plain form posts pass straight through
    requirementFiles: (req, res, next) =>
        enquiry.fields([
            { name: "drawings", maxCount: 5 },
            { name: "site_photos", maxCount: 5 },
            { name: "references", maxCount: 5 },
        ])(req, res, friendly(next)),
}
