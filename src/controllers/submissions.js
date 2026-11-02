const submissionModel = require("../models/submissions")
const requirementFiles = require("../utils/requirementFiles")

const validId = (value) => /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647

// Admin: how many submissions each form has (for the tab badges)
const counts = async (req, res, next) => {
    try {
        res.json(await submissionModel.counts())
    } catch (error) {
        next(error)
    }
}

// Admin: list one form's submissions
const list = async (req, res, next) => {
    try {
        const { form } = req.params
        if (!Object.hasOwn(submissionModel.FORMS, form)) return res.status(404).json({ message: "Unknown form." })
        const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : ""
        const rows = await submissionModel.findAll(form, search)
        res.json(form === "requirements" ? rows.map(requirementFiles.serialize) : rows)
    } catch (error) {
        next(error)
    }
}

// Admin: delete a submission (and any files sent with it)
const remove = async (req, res, next) => {
    try {
        const { form, id } = req.params
        if (!Object.hasOwn(submissionModel.FORMS, form)) return res.status(404).json({ message: "Unknown form." })
        if (!validId(id)) return res.status(400).json({ message: "Invalid submission ID." })
        const deleted = await submissionModel.remove(form, Number(id))
        if (!deleted) return res.status(404).json({ message: "Submission not found." })
        if (form === "requirements") await requirementFiles.removeAll(deleted.attachments)
        res.json({ message: "Submission deleted." })
    } catch (error) {
        next(error)
    }
}

module.exports = { counts, list, remove, validId }
