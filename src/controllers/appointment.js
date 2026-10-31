const appointmentModel = require("../models/appointment")

const appointment = async (req, res, next) => {
    try {
        const { username, email, mobile, service_type, message } = req.body
        if (!username || !email || !mobile || !service_type || !message)
            return res.status(400).json({ message: "Fill All The Fields" })
        await appointmentModel.create({
            name: username,
            email,
            mobile,
            service_type,
            message,
        })
        res.status(200).json({ message: "Your response is sent!!" })
    } catch (err) {
        next(err)
    }
}

module.exports = appointment
