const blogModel = require("../models/blog")

const blog = async (req, res, next) => {
    try {
        const blogs = await blogModel.findAll()
        res.status(200).json(blogs)
    } catch (error) {
        next(error)
    }
}

module.exports = { blog }
