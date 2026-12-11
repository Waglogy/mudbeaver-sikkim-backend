const path = require("node:path")
const imageStore = require("./imageStore")

const { directory, saveImage, removeImage } = imageStore({
    directory: path.resolve(process.env.TEAM_UPLOAD_DIR || path.join(__dirname, "../../uploads/teams")),
    width: 1200,
    height: 1500,
    label: "team",
})
function serialize(row) {
    const { image_filename, ...member } = row
    return { ...member, image_url: `/api/team-images/${image_filename}` }
}
module.exports = { directory, saveImage, removeImage, serialize }
