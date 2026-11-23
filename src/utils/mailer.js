const nodemailer = require("nodemailer")

// SMTP settings come from .env (SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM)
let transporter

function getTransporter() {
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
        throw Object.assign(new Error("Email is not set up yet. Please try again later or contact us."), { status: 503 })
    }
    if (!transporter) {
        const port = Number(process.env.SMTP_PORT) || 587
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port,
            secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        })
    }
    return transporter
}

const sendMail = ({ to, subject, text, html }) =>
    getTransporter().sendMail({
        from: process.env.MAIL_FROM || `Mud Beavers Sikkim <${process.env.SMTP_USER}>`,
        to,
        subject,
        text,
        html,
    })

module.exports = { sendMail }
