const express = require("express")
const router = express.Router()
const briefs = require("../controllers/clientBriefs")
const uploader = require("../middleware/multer")
const { sameOrigin, requireAdmin } = require("../middleware/admin")

// Admin: create and share brief links for converted clients, read their answers
router.get("/admin/client-briefs", sameOrigin, requireAdmin, briefs.list)
router.post("/admin/client-briefs", sameOrigin, requireAdmin, briefs.create)
router.post("/admin/client-briefs/:id/reopen", sameOrigin, requireAdmin, briefs.reopen)
router.delete("/admin/client-briefs/:id", sameOrigin, requireAdmin, briefs.remove)

// Public: the client's private link (the token is the only credential)
router.get("/client-briefs/:token", briefs.show)
router.post("/client-briefs/:token", uploader.requirementFiles, briefs.submit)

module.exports = router
