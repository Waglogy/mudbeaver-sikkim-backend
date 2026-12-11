const path = require("node:path")
const imageStore = require("./imageStore")

const { directory, saveImage, removeImage } = imageStore({
    directory: path.resolve(process.env.BLOG_UPLOAD_DIR || path.join(__dirname, "../../uploads/blogs")),
    width: 1800,
    height: 1800,
    label: "blog",
})
function filenameFromUrl(url) {
    const match = /^\/api\/blog-images\/([a-f0-9-]+\.webp)$/.exec(url || "")
    return match?.[1]
}
async function removeUrls(urls) {
    await Promise.all(urls.map(url => removeImage(filenameFromUrl(url))))
}
module.exports = { directory, saveImage, removeImage, filenameFromUrl, removeUrls }
