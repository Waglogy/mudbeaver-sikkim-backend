// Import Section

require("dotenv").config()
const app = require("./app")
const migrate = require("../db/migrate")

const { reconcilePayments } = require("./controllers/internship")

const port = process.env.PORT || 4000

// Safety net for the Razorpay webhook: on startup look back 30 days, then every
// 10 minutes look back 2 days for captured payments still marked pending.
function startPaymentReconcile() {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return
    const run = (days) =>
        reconcilePayments(days).catch((err) => console.error("Razorpay reconcile failed:", err.message))
    run(30)
    setInterval(() => run(2), 10 * 60 * 1000).unref()
}

// Bring the database schema up to date, then start the server. If the database
// can't be reached or the schema fails, exit so the container is restarted.

migrate()
    .then(() => {
        console.log("Database schema is up to date")
        app.listen(port, () => {
            console.log(`http://localhost:${port}`)
        })
        startPaymentReconcile()
    })
    .catch((err) => {
        console.error("Database migration failed:", err.message)
        process.exit(1)
    })
