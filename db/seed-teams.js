require("dotenv").config()
const fs = require("node:fs/promises")
const path = require("node:path")
const pool = require("../src/config/db")
const { saveImage, removeImage } = require("../src/utils/teamImages")
const members = require("./team-seed.json")

async function seed() {
    const client = await pool.connect()
    const created = []
    try {
        await client.query("BEGIN")
        await client.query("LOCK TABLE team_members IN EXCLUSIVE MODE")
        const { rows } = await client.query("SELECT COUNT(*)::int AS count FROM team_members")
        if (rows[0].count) {
            await client.query("COMMIT")
            console.log("Team already contains records; existing data was left unchanged.")
            return
        }
        for (const member of members) {
            const source = path.resolve(__dirname, "../../frontend/public", `.${member.source}`)
            const filename = await saveImage(await fs.readFile(source))
            created.push(filename)
            await client.query("INSERT INTO team_members (name, role, bio, sort_order, featured, image_filename) VALUES ($1,$2,$3,$4,$5,$6)", [member.name, member.role, member.bio, member.sort_order, member.featured, filename])
        }
        await client.query("COMMIT")
        console.log(`Imported ${members.length} team members and converted their photos to WebP.`)
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {})
        await Promise.all(created.map(removeImage))
        throw error
    } finally { client.release() }
}
seed().catch(error => { console.error("Team import failed:", error.message); process.exitCode = 1 }).finally(() => pool.end())
