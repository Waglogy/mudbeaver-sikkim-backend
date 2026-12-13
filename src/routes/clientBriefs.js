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
// Admin: send the design follow-up link once the brief is in, and reopen it
router.post("/admin/client-briefs/:id/followup/email", sameOrigin, requireAdmin, briefs.followupEmail)
router.post("/admin/client-briefs/:id/followup/reopen", sameOrigin, requireAdmin, briefs.followupReopen)

// Public: the client's private link (the token is the only credential)
router.get("/client-briefs/:token", briefs.show)
router.post("/client-briefs/:token", uploader.requirementFiles, briefs.submit)

// Public: the client's private follow-up link (/follow-up/<token>), a separate token
router.get("/followups/:token", briefs.followupShow)
router.post("/followups/:token", briefs.followupSubmit)

module.exports = router
