const path = require("node:path")
const imageStore = require("./imageStore")

// Pictures for the design follow-up sections and options. They're illustrations,
// not client data, so they're served publicly at /api/followup-images/.
const { directory, saveImage, removeImage } = imageStore({
    directory: path.resolve(process.env.FOLLOWUP_UPLOAD_DIR || path.join(__dirname, "../../uploads/followup")),
    width: 1200,
    height: 1200,
    label: "follow-up",
})
const imageUrl = (filename) => (filename ? `/api/followup-images/${filename}` : null)

// The form's sections and options with picture URLs in place of filenames
const serialize = (sections) =>
    sections.map(({ image_filename, options, ...section }) => ({
        ...section,
        image_url: imageUrl(image_filename),
        options: options.map(({ image_filename: filename, ...option }) => ({ ...option, image_url: imageUrl(filename) })),
    }))

module.exports = { directory, saveImage, removeImage, serialize }
