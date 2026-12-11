const express = require("express")
const cors = require("cors")
const { notFound, errorHandler } = require("./middleware/errorHandler")

// Init. App

const app = express()

// Behind Caddy + the Next.js proxy: use the real client IP (login rate limit)
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY)

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())

app.use(cors({ origin: allowedOrigins }))
app.use("/api/admin", express.json({ limit: "4kb" }))
// Razorpay signs the exact webhook bytes, so keep them raw
app.use("/api/internship/payment/webhook", express.raw({ type: "*/*", limit: "1mb" }))
// Public forms send short text only (files go through multer), so a small limit
// stops anyone from making the server buffer and parse huge bodies
app.use(express.urlencoded({ extended: true, limit: "100kb" }))
app.use(express.json({ limit: "100kb" }))

// Using Routes Middleware

app.use("/api", require("./routes/settings"))
app.use("/api", require("./routes/blogs"))
app.use("/api", require("./routes/teams"))
app.use("/api", require("./routes/submissions"))
app.use("/api", require("./routes/clientBriefs"))
app.use("/api", require("./routes/followupForm"))
app.use("/api", require("./routes/route"))

app.use(notFound)
app.use(errorHandler)

module.exports = app
