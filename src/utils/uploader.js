const fs = require("fs")
const cloudinary = require("../config/cloudinary")

const imageUploader = async (imagePath, folderName) => {
    try {
        const result = await cloudinary.uploader.upload(imagePath, {
            folder: `${folderName}`,
        })
        return result
    } catch (error) {
        throw Error(error.message)
    } finally {
        // Remove the temp file multer wrote to disk
        fs.unlink(imagePath, () => {})
    }
}

module.exports = imageUploader
