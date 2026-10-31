const multer = require("multer")
const path = require("path")
// Multer config
module.exports = multer({
    storage: multer.diskStorage({}),
    // limits: { fileSize: 1 * 1024 * 1024 }, // 1 MB
    fileFilter: (req, file, cb) => {
        let ext = path.extname(file.originalname).toLowerCase()
        if (ext !== ".jpg" && ext !== ".jpeg" && ext !== ".png") {
            const error = new Error("Unsupported file type!")
            error.status = 400
            cb(error, false)
            return
        }
        cb(null, true)
    },
})
