const router = require("express").Router()
const contact = require("../controllers/contact")
const servicesController = require("../controllers/services")
const internshipController = require("../controllers/internship")
const requirementController = require("../controllers/requirement")
const appointmentController = require("../controllers/appointment")
const uploader = require("../middleware/multer")
const { blog } = require("../controllers/blog")

// Health Check

router.get("/health", (req, res) => {
    res.json({ status: "ok" })
})

// Blogs

router.get("/blogs", blog)

// 1. Contact

router.post("/contact", contact.contactData)

// 2. Services

router.post("/services", servicesController.servicesPost)

// 3. Internship

router.post(
    "/internship",
    uploader.single("image"),
    internshipController.internshipData,
)

router.get("/internship-data", internshipController.getInternshipData)

// 4. Requirements

router.post("/requirements", requirementController)

// 5. Appointments

router.post("/appointment", appointmentController)

module.exports = router
