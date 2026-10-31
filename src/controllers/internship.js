const internshipModel = require("../models/internship")
const imageUploader = require("../utils/uploader")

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
            institution,
        } = req.body
        if (
            !name ||
            !date_of_birth ||
            !email ||
            !phone ||
            !address ||
            !city ||
            !region ||
            !zip_code ||
            !institution ||
            !req.file
        )
            return res.status(400).json({ message: "Fill All The Fields" })
        const imagePath = req.file.path
        const result = await imageUploader(imagePath, "MudBeaverSikkim")
        await internshipModel.create({
            name,
            date_of_birth,
            email,
            phone,
            address,
            city,
            region,
            zip_code,
            institution,
            screenshot: result.secure_url,
        })
        res.status(201).json({
            message:
                "Thankyou for enrolling in this training 🙌 Now you'll be shortly directed to you respective batch on WhatsApp by one of our Admin!Hope you'll have a great time learning all about Natural Building & Sustainability🌱",
        })
    } catch (error) {
        next(error)
    }
}

const getInternshipData = async (req, res, next) => {
    try {
        const result = await internshipModel.findAll()
        res.status(200).json(result)
    } catch (error) {
        next(error)
    }
}

module.exports = { internshipData, getInternshipData }
