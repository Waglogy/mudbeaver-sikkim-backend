const crypto = require("node:crypto")
const briefModel = require("../models/clientBriefs")
const followupForm = require("../models/followupForm")
const requirementFiles = require("../utils/requirementFiles")
const { serialize: serializeForm } = require("../utils/followupImages")
const { sendMail } = require("../utils/mailer")
const { validId } = require("./submissions")

const TOKEN = /^[A-Za-z0-9_-]{24}$/
const FOLLOWUP_TOKEN = /^[a-f0-9]{32}$/
// One plain address only, so a brief can't make us email anyone else
const EMAIL = /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/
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

// Admin view: add where each file is served from and the client's links
function serialize(row) {
    return {
        ...requirementFiles.serialize(row),
        link: `/brief/${row.token}`,
        followup_link: `/follow-up/${row.followup_token}`,
    }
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

// Public: the follow-up link. While it's open, the client sees what they sent in
// their brief (to check it) and the form to fill in.
const followupShow = async (req, res, next) => {
    try {
        const brief = FOLLOWUP_TOKEN.test(req.params.token) && (await briefModel.findByFollowupToken(req.params.token))
        if (!brief) return res.status(404).json({ message: "This link is not valid." })
        const open = brief.status === "submitted" && brief.followup_status === "pending"
        res.set("Cache-Control", "no-store").json({
            name: brief.name,
            status: brief.status,
            followup_status: brief.followup_status,
            brief: open ? { ...brief.answers, files: brief.attachments.map(({ kind, name }) => ({ kind, name })) } : null,
            form: open ? serializeForm(await followupForm.findAll()) : null,
        })
    } catch (error) {
        next(error)
    }
}

// JSON { sections: [{ id, options: [ids] }], note } -> the same, checked
function followupSelection(body) {
    const sections = body?.sections
    const valid =
        Array.isArray(sections) &&
        sections.length > 0 &&
        sections.length <= followupForm.MAX_SECTIONS &&
        followupForm.isIdList(sections.map((section) => section?.id)) &&
        sections.every(
            (section) =>
                followupForm.isIdList(section.options) && section.options.length <= followupForm.MAX_OPTIONS,
        )
    if (!valid) throw invalid("Choose at least one kind of work.")
    const note = body.note ?? ""
    if (typeof note !== "string" || note.trim().length > 2000)
        throw invalid("Keep your note to 2,000 characters or fewer.")
    return { sections: sections.map(({ id, options }) => ({ id, options })), note: note.trim() }
}

// Public: the client's follow-up choices, accepted once unless an admin reopens it
const followupSubmit = async (req, res, next) => {
    try {
        if (!FOLLOWUP_TOKEN.test(req.params.token)) return res.status(404).json({ message: "This link is not valid." })
        const { sections, note } = followupSelection(req.body)
        const form = await followupForm.findAll()
        const answers = followupForm.buildAnswers(form, sections, note)
        // The form changed while they were filling it in: send it back to check again
        if (!answers)
            return res.status(409).json({
                message: "We updated this form while you were filling it in. Please check your choices and send them again.",
                form: serializeForm(form),
            })
        if (!(await briefModel.submitFollowup(req.params.token, answers)))
            return res.status(409).json({ message: "This follow-up has already been sent, or the link is no longer open." })
        res.json({ message: "Thank you! We've received your choices." })
    } catch (error) {
        next(error)
    }
}

// Admin: email the client their follow-up link (only once their brief is in)
const followupEmail = async (req, res, next) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid brief ID." })
        const brief = await briefModel.findById(Number(req.params.id))
        if (!brief) return res.status(404).json({ message: "This brief no longer exists." })
        if (brief.status !== "submitted")
            return res.status(409).json({ message: "The client hasn't sent their brief yet." })
        if (brief.followup_status !== "pending")
            return res.status(409).json({ message: "The client has already answered the follow-up." })
        const email = brief.answers?.email
        if (!EMAIL.test(email || ""))
            return res.status(400).json({
                message: "The email address in this brief doesn't look valid. Copy the link and send it another way.",
            })
        // sameOrigin has checked Origin against CORS_ORIGIN, so it's the site's own address
        const link = `${req.headers.origin}/follow-up/${brief.followup_token}`
        const firstName = (brief.answers.name || brief.name).split(/\s+/)[0]
        await sendMail({
            to: email,
            subject: "Next step for your project with Mud Beavers Sikkim",
            text: `Hi ${firstName},\n\nThank you for sending us your project brief. As a next step, please tell us which work you need and the building techniques you prefer:\n\n${link}\n\nYou'll first see the details you sent us, so you can check them, and then a few quick questions.\n\nMud Beavers Sikkim`,
        }).catch((error) => {
            if (error.status) throw error
            console.error("Unable to send follow-up email:", error.message)
            throw Object.assign(new Error("We couldn't send the email. Check the address or try again."), { status: 502 })
        })
        const updated = await briefModel.markFollowupEmailed(brief.id)
        if (!updated) return res.status(404).json({ message: "This brief no longer exists." })
        res.json(serialize(updated))
    } catch (error) {
        next(error)
    }
}

// Admin: let the client send the follow-up again with the same link
const followupReopen = async (req, res, next) => {
    try {
        if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid brief ID." })
        const brief = await briefModel.reopenFollowup(Number(req.params.id))
        if (!brief) return res.status(404).json({ message: "This brief no longer exists." })
        res.json(serialize(brief))
    } catch (error) {
        next(error)
    }
}

module.exports = {
    list,
    create,
    reopen,
    remove,
    show,
    submit,
    followupShow,
    followupSubmit,
    followupEmail,
    followupReopen,
}
