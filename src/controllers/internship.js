const internshipModel = require("../models/internship")
const { saveFile, removeFile, serialize } = require("../utils/internshipFiles")
const settings = require("../models/settings")

const internshipData = async (req, res, next) => {
    try {
        const {
            name,
            date_of_birth,
            email,
            phone,
            address,
            city,
            region,
            zip_code,
            background,
        } = req.body
        // The institute name is only asked for (and kept) for institute applicants
        const institution =
            background === "institute" && typeof req.body.institution === "string"
                ? req.body.institution.trim().slice(0, 254)
                : null
        if (
            !name ||
            !date_of_birth ||
            !email ||
            !phone ||
            !address ||
            !city ||
            !region ||
            !zip_code ||
            !internshipModel.BACKGROUNDS.includes(background) ||
            (background === "institute" && !institution) ||
            !req.file
        )
            return res.status(400).json({ message: "Fill All The Fields" })
        const filename = await saveFile(req.file)
        await internshipModel.create({
            name,
            date_of_birth,
            email,
            phone,
            address,
            city,
            region,
            zip_code,
            background,
            institution,
            screenshot: filename,
        }).catch(async (error) => {
            await removeFile(filename)
            throw error
        })
        res.status(201).json({
            message:
                "Thankyou for enrolling in this training 🙌 Now you'll be shortly directed to you respective batch on WhatsApp by one of our Admin!Hope you'll have a great time learning all about Natural Building & Sustainability🌱",
        })
    } catch (error) {
        next(error)
    }
}

// Runs before the upload so nothing is stored while applications are closed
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
// filter by status and background)
const listApplications = async (req, res, next) => {
    try {
        const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : ""
        const status = internshipModel.STATUSES.includes(req.query.status) ? req.query.status : ""
        const background = internshipModel.BACKGROUNDS.includes(req.query.background) ? req.query.background : ""
        res.json((await internshipModel.findAll({ search, status, background })).map(serialize))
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

module.exports = { internshipData, ensureOpen, listApplications, updateApplicationStatus, deleteApplication }
