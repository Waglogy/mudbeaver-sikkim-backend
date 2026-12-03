// Marks applications paid for Razorpay payments captured in the last few days
// that never reached the server. The server already does this every 10 minutes
// (see src/index.js); this is for a one-off longer look-back.
// Usage: npm run payments:reconcile -- [days, default 30]

require("dotenv").config()
const pool = require("../src/config/db")
const { reconcilePayments } = require("../src/controllers/internship")

reconcilePayments(Math.max(1, Number(process.argv[2]) || 30))
    .then((fixed) => console.log(fixed ? `${fixed} application(s) marked paid.` : "Nothing to fix: every captured payment is already recorded."))
    .catch(error => {
        console.error(error.message)
        process.exitCode = 1
    })
    // Let receipt emails go out before closing the pool
    .finally(() => setTimeout(() => pool.end(), 5000))
