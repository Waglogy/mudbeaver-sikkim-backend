const serviceModel = require("../models/services")

const servicesPost = async (req, res, next) => {
    try {
        const { name, email, mobile, service_type, message } = req.body
        if (!name || !email || !mobile || !service_type || !message)
            return res.status(404).json({ message: "Fill All The Credentials" })
        await serviceModel.create({
            name,
            email,
            mobile,
            service_type,
            message,
        })
        res.status(200).json({ message: "Successful" })
    } catch (error) {
        next(error)
    }
}

module.exports = { servicesPost }
