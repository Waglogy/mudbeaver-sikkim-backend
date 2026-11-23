const express = require("express")
const router = express.Router()
const settings = require("../models/settings")
const internshipController = require("../controllers/internship")
const { sameOrigin, requireAdmin } = require("../middleware/admin")
const internshipFiles = require("../utils/internshipFiles")

const asyncRoute = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res)).catch(next)

// Public: is the internship application open?
router.get(
    "/settings/internship",
    asyncRoute(async (req, res) => {
        res.set("Cache-Control", "no-store").json({
            open: await settings.isInternshipOpen(),
            pricing: await settings.getInternshipPricing(),
        })
    }),
)

// Admin: open or close internship applications
router.put(
    "/admin/settings/internship",
    sameOrigin,
    requireAdmin,
    asyncRoute(async (req, res) => {
        if (typeof req.body?.open !== "boolean")
            return res.status(400).json({ message: "Choose open or closed." })
        await settings.set("internship_open", req.body.open)
        res.json({ open: req.body.open })
    }),
)

// Admin: applicant categories, fee options and their prices (whole rupees)
router.put(
    "/admin/settings/internship-pricing",
    sameOrigin,
    requireAdmin,
    asyncRoute(async (req, res) => {
        const { pricing, error } = settings.parsePricing(req.body)
        if (error) return res.status(400).json({ message: error })
        await settings.set("internship_pricing", pricing)
        res.json({ pricing })
    }),
)

// Admin: review internship applications (personal data, so admin only)
router.get(
    "/admin/internships",
    sameOrigin,
    requireAdmin,
    internshipController.listApplications,
)

// Admin: online payments report
router.get(
    "/admin/payments",
    sameOrigin,
    requireAdmin,
    internshipController.listPayments,
)

// Admin: payment screenshots / PDFs (never public)
router.use(
    "/admin/internship-files",
    sameOrigin,
    requireAdmin,
    (req, res, next) =>
        internshipFiles.FILENAME.test(req.path.slice(1))
            ? next()
            : res.status(404).json({ message: "Not Found" }),
    express.static(internshipFiles.directory, {
        dotfiles: "deny",
        index: false,
        fallthrough: false,
        setHeaders(res) {
            res.set("X-Content-Type-Options", "nosniff")
            res.set("Cache-Control", "private, no-store")
        },
    }),
)

router.patch(
    "/admin/internships/:id",
    sameOrigin,
    requireAdmin,
    internshipController.updateApplicationStatus,
)

router.delete(
    "/admin/internships/:id",
    sameOrigin,
    requireAdmin,
    internshipController.deleteApplication,
)

module.exports = router
