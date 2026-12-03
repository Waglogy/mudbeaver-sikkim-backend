const internshipModel = require("../models/internship")
const emailOtp = require("../models/emailOtp")
const { removeFile, serialize } = require("../utils/internshipFiles")
const settings = require("../models/settings")
const { sendMail } = require("../utils/mailer")
const { keyId: razorpayKeyId, createOrder, fetchOrder, fetchPayments, isValidPayment, isValidWebhook } = require("../utils/razorpay")

const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/
const normalizeEmail = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "")
const rupees = (amount) => `₹${Number(amount).toLocaleString("en-IN")}`

// Per-IP limit on codes sent, on top of the per-email limit in the database.
// Only codes actually emailed count, so refused or failed requests don't lock anyone out.
const IP_SEND_LIMIT = 20
const ipSends = new Map()
function ipLimited(ip) {
    const now = Date.now()
    for (const [key, value] of ipSends) if (value.expires <= now) ipSends.delete(key)
    return (ipSends.get(ip)?.count || 0) >= IP_SEND_LIMIT
}
function recordIpSend(ip) {
    const entry = ipSends.get(ip) || { count: 0, expires: Date.now() + 60 * 60 * 1000 }
    entry.count++
    if (ipSends.size < 10000 || ipSends.has(ip)) ipSends.set(ip, entry)
}

// 1. Email a one-time code to the applicant
const sendOtp = async (req, res, next) => {
    try {
        const email = normalizeEmail(req.body?.email)
        if (!EMAIL.test(email) || email.length > 254)
            return res.status(400).json({ message: "Enter a valid email address." })
        if (ipLimited(req.ip))
            return res.status(429).json({ message: "Too many codes requested. Please try again later." })
        const sends = await emailOtp.recentSends(email)
        if (sends.minute > 0)
            return res.status(429).json({ message: "Please wait a minute before requesting another code." })
        if (sends.hour >= 5)
            return res.status(429).json({ message: "Too many codes requested for this email. Try again in an hour." })
        const { id, code } = await emailOtp.create(email)
        await sendMail({
            to: email,
            subject: `${code} is your Mud Beavers verification code`,
            text: `Your verification code for the Mud Beavers training cum internship application is ${code}.\n\nIt expires in ${emailOtp.CODE_TTL_MINUTES} minutes. If you didn't request it, you can ignore this email.`,
            html: `<p>Your verification code for the Mud Beavers training cum internship application is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It expires in ${emailOtp.CODE_TTL_MINUTES} minutes. If you didn't request it, you can ignore this email.</p>`,
        }).catch(async (error) => {
            await emailOtp.remove(id).catch(() => {})
            if (error.status) throw error
            console.error("Unable to send verification email:", error.message)
            throw Object.assign(new Error("We couldn't send the code. Check the email address and try again."), { status: 502 })
        })
        recordIpSend(req.ip)
        res.json({ message: `We've sent a 6-digit code to ${email}.` })
    } catch (error) {
        next(error)
    }
}

// 2. Check the code; returns a token that lets this email submit the application
const verifyOtp = async (req, res, next) => {
    try {
        const email = normalizeEmail(req.body?.email)
        const code = typeof req.body?.code === "string" ? req.body.code.trim() : ""
        if (!EMAIL.test(email) || !/^\d{6}$/.test(code))
            return res.status(400).json({ message: "Enter the 6-digit code from your email." })
        const result = await emailOtp.verify(email, code)
        if (result.error) return res.status(400).json({ message: result.error })
        res.json({ token: result.token, message: "Email verified." })
    } catch (error) {
        next(error)
    }
}

// 3. Save the application (payment pending) and open a Razorpay order for its fee
const internshipData = async (req, res, next) => {
    try {
        const {
            name,
            date_of_birth,
            phone,
            address,
            city,
            region,
            zip_code,
            background,
        } = req.body || {}
        const email = normalizeEmail(req.body?.email)
        const pricing = await settings.getInternshipPricing()
        const category = pricing.categories.find((item) => item.id === background)
        const option = pricing.options.find((item) => item.id === req.body.fee_option)
        // The institute name is only asked for (and kept) for categories that need it
        const institution =
            category?.ask_institution && typeof req.body.institution === "string"
                ? req.body.institution.trim().slice(0, 254)
                : null
        const text = [name, date_of_birth, phone, address, city, region, zip_code]
        if (
            text.some((value) => typeof value !== "string" || !value.trim() || value.length > 254) ||
            !EMAIL.test(email) ||
            !category ||
            !option ||
            (category.ask_institution && !institution)
        )
            return res.status(400).json({ message: "Fill All The Fields" })
        if (!(await emailOtp.isVerified(email, req.body.email_token)))
            return res.status(401).json({ message: "Please verify your email again before paying." })

        const amount = category.prices[option.id]
        const order = await createOrder({
            amount,
            receipt: `internship_${Date.now()}`,
            notes: { name: name.trim(), email, background: category.label, fee_option: option.label },
        })
        await internshipModel.createPending({
            name: name.trim(),
            date_of_birth,
            email,
            phone,
            address: address.trim(),
            city: city.trim(),
            region: region.trim(),
            zip_code,
            background: category.id,
            background_label: category.label,
            institution,
            fee_option: option.id,
            fee_option_label: option.label,
            amount,
            razorpay_order_id: order.id,
        })
        res.status(201).json({
            key: razorpayKeyId(),
            order_id: order.id,
            amount: order.amount,
            currency: order.currency,
            description: `Training cum internship · ${category.label} · ${option.label}`,
            prefill: { name: name.trim(), email, contact: phone },
        })
    } catch (error) {
        next(error)
    }
}

const SUCCESS_MESSAGE =
    "Payment received. Thank you for enrolling in this training 🙌 One of our admins will add you to your batch on WhatsApp shortly. We hope you have a great time learning all about Natural Building & Sustainability 🌱"

// Marks the order paid and emails a receipt the first time. fallback ({ email, amount })
// finds the application when a retry has since replaced its order ID.
async function confirmPayment(orderId, paymentId, fallback) {
    const paid = await internshipModel.markPaid(orderId, paymentId, fallback)
    if (!paid) return
    sendMail({
        to: paid.email,
        subject: "Your Mud Beavers internship payment is confirmed",
        text: `Hi ${paid.name},\n\nWe've received your payment of ${rupees(paid.amount)} for the Mud Beavers training cum internship (${paid.background_label}, ${paid.fee_option_label}).\nPayment ID: ${paymentId}\n\nOne of our admins will add you to your batch on WhatsApp shortly.\n\nMud Beavers Sikkim`,
    }).catch((error) => console.error("Unable to send payment confirmation:", error.message))
}

// 4. Razorpay Checkout success: check the signature before trusting the payment
const verifyPayment = async (req, res, next) => {
    try {
        const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {}
        if (typeof orderId !== "string" || typeof paymentId !== "string" || !isValidPayment(orderId, paymentId, signature))
            return res.status(400).json({ message: "We couldn't confirm this payment. If money was deducted, please contact us with your payment ID." })
        if (!(await internshipModel.findByOrder(orderId))) {
            // A retry replaced this order ID on the application; find it by the order's email and amount
            const order = await fetchOrder(orderId).catch(() => null)
            if (order?.notes?.email)
                await confirmPayment(orderId, paymentId, { email: normalizeEmail(order.notes.email), amount: order.amount / 100 })
            if (!(await internshipModel.findByOrder(orderId)))
                return res.status(404).json({ message: "Application not found. Please contact us with your payment ID." })
            return res.json({ message: SUCCESS_MESSAGE })
        }
        await confirmPayment(orderId, paymentId)
        res.json({ message: SUCCESS_MESSAGE })
    } catch (error) {
        next(error)
    }
}

// Razorpay webhook (payment.captured / order.paid). Confirms payments whose
// Checkout never reported back, e.g. the applicant closed the page or the UPI
// app didn't return to the browser. Needs RAZORPAY_WEBHOOK_SECRET and a raw body.
const paymentWebhook = async (req, res, next) => {
    try {
        if (!Buffer.isBuffer(req.body) || !isValidWebhook(req.body, req.get("x-razorpay-signature")))
            return res.status(400).json({ message: "Invalid signature." })
        const event = JSON.parse(req.body.toString("utf8"))
        const payment = event.payload?.payment?.entity
        if (["payment.captured", "order.paid"].includes(event.event) && payment?.status === "captured" && payment.order_id) {
            const notes = event.payload.order?.entity?.notes || payment.notes || {}
            await confirmPayment(payment.order_id, payment.id, {
                email: normalizeEmail(notes.email || payment.email),
                amount: payment.amount / 100,
            })
        }
        res.json({ ok: true })
    } catch (error) {
        next(error)
    }
}

// Confirms Razorpay payments captured in the last `days` days that never reached
// the server (missed Checkout callback and webhook). Runs on a timer from index.js.
// Returns how many applications were marked paid.
async function reconcilePayments(days = 2) {
    const to = Math.floor(Date.now() / 1000)
    const from = to - days * 24 * 60 * 60
    let fixed = 0
    for (let skip = 0; ; skip += 100) {
        const { items = [] } = await fetchPayments({ from, to, skip })
        for (const payment of items) {
            if (payment.status !== "captured" || !payment.order_id) continue
            const before = await internshipModel.findByOrder(payment.order_id)
            if (before?.payment_status === "paid") continue
            await confirmPayment(payment.order_id, payment.id, {
                email: normalizeEmail(payment.notes?.email || payment.email),
                amount: payment.amount / 100,
            })
            if ((await internshipModel.findByOrder(payment.order_id))?.payment_status === "paid") {
                fixed++
                console.log(`Razorpay reconcile: marked paid ${payment.id} (order ${payment.order_id})`)
            }
        }
        if (items.length < 100) break
    }
    return fixed
}

// Refuses new codes and applications while internships are closed
const ensureOpen = async (req, res, next) => {
    try {
        if (!(await settings.isInternshipOpen()))
            return res.status(403).json({
                message:
                    "There is no internship open at the moment. Please check back later.",
            })
        next()
    } catch (error) {
        next(error)
    }
}

// Admin: list applications (search by name, email, phone, institution or city;
// filter by status, background and payment)
const listApplications = async (req, res, next) => {
    try {
        const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : ""
        const status = internshipModel.STATUSES.includes(req.query.status) ? req.query.status : ""
        const background = /^[a-z0-9][a-z0-9-]{0,39}$/.test(req.query.background || "") ? req.query.background : ""
        const payment = internshipModel.PAYMENT_STATUSES.includes(req.query.payment) ? req.query.payment : ""
        res.json((await internshipModel.findAll({ search, status, background, payment })).map(serialize))
    } catch (error) {
        next(error)
    }
}

// Admin: Razorpay payments report (filter by status, date range and search)
const listPayments = async (req, res, next) => {
    try {
        const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : ""
        const payment = ["paid", "pending"].includes(req.query.payment) ? req.query.payment : ""
        const date = (value) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "")
        res.json(await internshipModel.findPayments({ search, payment, from: date(req.query.from), to: date(req.query.to) }))
    } catch (error) {
        next(error)
    }
}

// Admin: mark an application as new, reviewed or contacted
const updateApplicationStatus = async (req, res, next) => {
    try {
        if (!/^[1-9]\d{0,9}$/.test(req.params.id) || Number(req.params.id) > 2147483647)
            return res.status(400).json({ message: "Invalid application ID." })
        if (!internshipModel.STATUSES.includes(req.body?.status))
            return res.status(400).json({ message: "Choose new, reviewed or contacted." })
        const updated = await internshipModel.updateStatus(Number(req.params.id), req.body.status)
        if (!updated) return res.status(404).json({ message: "Application not found." })
        res.json(updated)
    } catch (error) {
        next(error)
    }
}

// Admin: delete an application and its payment screenshot / PDF
const deleteApplication = async (req, res, next) => {
    try {
        if (!/^[1-9]\d{0,9}$/.test(req.params.id) || Number(req.params.id) > 2147483647)
            return res.status(400).json({ message: "Invalid application ID." })
        const deleted = await internshipModel.remove(Number(req.params.id))
        if (!deleted) return res.status(404).json({ message: "Application not found." })
        await removeFile(deleted.screenshot)
        res.json({ message: "Application deleted." })
    } catch (error) {
        next(error)
    }
}

module.exports = { sendOtp, verifyOtp, internshipData, verifyPayment, paymentWebhook, reconcilePayments, ensureOpen, listApplications, listPayments, updateApplicationStatus, deleteApplication }
