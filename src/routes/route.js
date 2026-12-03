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

// Verify email by one-time code, then apply and pay with Razorpay
router.post("/internship/otp", internshipController.ensureOpen, internshipController.sendOtp)
router.post("/internship/otp/verify", internshipController.verifyOtp)
router.post("/internship", internshipController.ensureOpen, internshipController.internshipData)
router.post("/internship/payment/verify", internshipController.verifyPayment)
// Razorpay Dashboard → Webhooks: payment.captured, order.paid (raw body, see app.js)
router.post("/internship/payment/webhook", internshipController.paymentWebhook)


// 4. Requirements

router.post("/requirements", uploader.requirementFiles, requirementController)

// 5. Appointments

router.post("/appointment", appointmentController)

module.exports = router
