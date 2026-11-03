const express = require("express")
const router = express.Router()
const submissions = require("../controllers/submissions")
const { sameOrigin, requireAdmin } = require("../middleware/admin")
const requirementFiles = require("../utils/requirementFiles")

// Admin: website form submissions (personal data, so admin only)
router.get("/admin/submissions", sameOrigin, requireAdmin, submissions.counts)
router.get("/admin/submissions/:form", sameOrigin, requireAdmin, submissions.list)
router.delete("/admin/submissions/:form/:id", sameOrigin, requireAdmin, submissions.remove)

// Admin: drawings and photos sent with project enquiries (never public)
router.use(
    "/admin/requirement-files",
    sameOrigin,
    requireAdmin,
    (req, res, next) =>
        requirementFiles.FILENAME.test(req.path.slice(1))
            ? next()
            : res.status(404).json({ message: "Not Found" }),
    express.static(requirementFiles.directory, {
        dotfiles: "deny",
        index: false,
        fallthrough: false,
        setHeaders(res, filePath) {
            res.set("X-Content-Type-Options", "nosniff")
            // Browsers can't show DWG files, so download them for AutoCAD
            if (filePath.endsWith(".dwg")) {
                res.set("Content-Type", "application/acad")
                res.set("Content-Disposition", "attachment")
            }
            res.set("Cache-Control", "private, no-store")
        },
    }),
)

module.exports = router
