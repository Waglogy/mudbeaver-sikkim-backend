const contactModel = require("../models/contact")

const contactData = async (req, res, next) => {
    try {
        const { name, email, subject, message } = req.body
        if (!name || !email || !subject || !message)
            return res.status(404).json({ message: "Fill All The Credentials" })
        await contactModel.create({ name, email, subject, message })
        res.status(200).json({ message: "Successful" })
    } catch (error) {
        next(error)
    }
}

module.exports = { contactData }
