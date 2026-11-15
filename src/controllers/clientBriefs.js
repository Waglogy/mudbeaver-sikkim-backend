const crypto = require("node:crypto")
const briefModel = require("../models/clientBriefs")
const requirementFiles = require("../utils/requirementFiles")
const { validId } = require("./submissions")

const TOKEN = /^[A-Za-z0-9_-]{24}$/
const invalid = (message) => Object.assign(new Error(message), { status: 400 })

// The project brief: the website's project enquiry questions plus the plot area
// field -> [label, maximum length, number?]
const ANSWERS = {
    username: ["your name", 120],
    email: ["your email", 200],
    phone: ["your phone number", 20],
    address: ["your address", 300],
    site_details: ["the site details", 500],
    category: ["the category", 200],
    plot_area: ["the plot area", 12, true],
    area: ["the built-up area", 12, true],
    budget: ["the budget", 15, true],
    services: ["the services required", 300],
    message: ["the project description", 10000],
}

function answers(body) {
    const result = {}
    for (const [field, [label, max, number]] of Object.entries(ANSWERS)) {
        const value = typeof body[field] === "string" ? body[field].trim() : ""
        if (!value || value.length > max) throw invalid(`Enter ${label}.`)
        if (number && !/^\d+(\.\d+)?$/.test(value)) throw invalid(`Enter ${label} as a number.`)
        result[field === "username" ? "name" : field] = value
    }
    return result
}

// Admin view: add where each file is served from and the client's link
function serialize(row) {
    return { ...requirementFiles.serialize(row), link: `/brief/${row.token}` }
}

// Admin: every client brief, newest first
const list = async (req, res, next) => {
    try {
        res.json((await briefModel.findAll()).map(serialize))
    } catch (error) {
        next(error)
    }
}

// Admin: new brief link for a client
const create = async (req, res, next) => {
    try {
        const text = (key, max, required = false) => {
            const value = req.body?.[key] ?? ""
            if (typeof value !== "string" || value.trim().length > max || (required && !value.trim()))
                throw invalid(`Enter a valid ${key} (maximum ${max} characters).`)
            return value.trim()
        }
        const brief = await briefModel.create({
            token: crypto.randomBytes(18).toString("base64url"),
            name: text("name", 120, true),
            email: text("email", 200),
            phone: text("phone", 20),
            note: text("note", 500),
        })
        res.status(201).json(serialize(brief))
    } catch (error) {
        next(error)
    }
}

// Admin: let the client send the brief again
const reopen = async (req, res, next) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid brief ID." })
        const brief = await briefModel.reopen(Number(req.params.id))
        if (!brief) return res.status(404).json({ message: "This brief no longer exists." })
        res.json(serialize(brief))
    } catch (error) {
        next(error)
    }
}

// Admin: delete a brief, its link and any files sent with it
const remove = async (req, res, next) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid brief ID." })
        const deleted = await briefModel.remove(Number(req.params.id))
        if (!deleted) return res.status(404).json({ message: "This brief no longer exists." })
        await requirementFiles.removeAll(deleted.attachments)
        res.json({ message: "Brief deleted." })
    } catch (error) {
        next(error)
    }
}

// Public: who the link is for, and whether it can still be filled in
const show = async (req, res, next) => {
    try {
        const brief = TOKEN.test(req.params.token) && (await briefModel.findByToken(req.params.token))
        if (!brief) return res.status(404).json({ message: "This link is not valid." })
        res.set("Cache-Control", "no-store").json(brief)
    } catch (error) {
        next(error)
    }
}

// Public: the client sends their brief (once, unless an admin reopens it)
const submit = async (req, res, next) => {
    try {
        if (!TOKEN.test(req.params.token)) return res.status(404).json({ message: "This link is not valid." })
        const values = answers(req.body || {})
        const attachments = await requirementFiles.saveAll(req.files)
        let saved
        try {
            saved = await briefModel.submit(req.params.token, values, attachments)
        } catch (error) {
            await requirementFiles.removeAll(attachments)
            throw error
        }
        if (!saved) {
            await requirementFiles.removeAll(attachments)
            return res.status(409).json({ message: "This brief has already been sent, or the link is no longer valid." })
        }
        await requirementFiles.removeAll(saved.previous)
        res.json({ message: "Thank you! Your project brief has been sent." })
    } catch (error) {
        next(error)
    }
}

module.exports = { list, create, reopen, remove, show, submit }
