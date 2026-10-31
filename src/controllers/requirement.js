const requirementModel = require("../models/requirements")

const requirements = async (req, res, next) => {
    try {
        const {
            username,
            message,
            services,
            category,
            budget,
            area,
            site_details,
            email,
            address,
            phone,
        } = req.body
        if (
            !username ||
            !message ||
            !services ||
            !category ||
            !budget ||
            !area ||
            !site_details ||
            !email ||
            !address ||
            !phone
        )
            return res.status(400).json({ message: "Fill all the fields" })
        await requirementModel.create({
            name: username,
            message,
            services,
            category,
            budget,
            area,
            site_details,
            email,
            address,
            phone,
        })
        res.status(200).json({ message: "Your Response Is Saved" })
    } catch (err) {
        next(err)
    }
}

module.exports = requirements
