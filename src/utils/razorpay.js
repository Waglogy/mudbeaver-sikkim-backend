const crypto = require("node:crypto")

// Razorpay keys from .env (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)
const keyId = () => process.env.RAZORPAY_KEY_ID
const keySecret = () => process.env.RAZORPAY_KEY_SECRET

const notConfigured = () =>
    Object.assign(new Error("Online payment is not set up yet. Please try again later or contact us."), { status: 503 })

// amount in rupees; Razorpay works in paise
async function createOrder({ amount, receipt, notes }) {
    if (!keyId() || !keySecret()) throw notConfigured()
    const res = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Basic ${Buffer.from(`${keyId()}:${keySecret()}`).toString("base64")}`,
        },
        body: JSON.stringify({ amount: amount * 100, currency: "INR", receipt, notes }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
        console.error("Razorpay order failed:", res.status, data.error?.description || data)
        throw Object.assign(new Error("Could not start the payment. Please try again."), { status: 502 })
    }
    return data
}

async function get(path) {
    if (!keyId() || !keySecret()) throw notConfigured()
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${keyId()}:${keySecret()}`).toString("base64")}` },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`Razorpay GET ${path} failed: ${res.status} ${data.error?.description || ""}`)
    return data
}

const fetchOrder = (orderId) => get(`/orders/${encodeURIComponent(orderId)}`)

// Payments made between two unix timestamps (seconds), up to 100 per page
const fetchPayments = ({ from, to, skip = 0 }) => get(`/payments?from=${from}&to=${to}&count=100&skip=${skip}`)

function matches(expected, received) {
    if (typeof received !== "string") return false
    const a = Buffer.from(expected)
    const b = Buffer.from(received)
    return a.length === b.length && crypto.timingSafeEqual(a, b)
}

const hmac = (secret, value) => crypto.createHmac("sha256", secret).update(value).digest("hex")

// Signature Razorpay Checkout returns after a successful payment
const isValidPayment = (orderId, paymentId, signature) =>
    Boolean(keySecret()) && matches(hmac(keySecret(), `${orderId}|${paymentId}`), signature)

// Signature on webhooks Razorpay sends to /internship/payment/webhook (RAZORPAY_WEBHOOK_SECRET)
const isValidWebhook = (rawBody, signature) =>
    Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) &&
    matches(hmac(process.env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature)

module.exports = { keyId, createOrder, fetchOrder, fetchPayments, isValidPayment, isValidWebhook }
