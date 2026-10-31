require("dotenv").config()
const fs = require("node:fs/promises")
const path = require("node:path")
const pool = require("../src/config/db")
const { saveImage, removeImage } = require("../src/utils/blogImages")
const posts = require("./blog-seed.json")
async function seed() {
    const client = await pool.connect()
    const saved = []
    try {
        await client.query("BEGIN")
        await client.query("LOCK TABLE blogs IN EXCLUSIVE MODE")
        // Stable keys make repeated seeding safe even after an article is edited.
        for (const [index, post] of posts.entries()) {
            const key = `starter-blog-${index + 1}`
            const existing = await client.query("SELECT id FROM blogs WHERE seed_key=$1", [key])
            if (existing.rows.length) continue
            const images = []
            for (const source of post.sources) {
                const filename = await saveImage(await fs.readFile(path.resolve(__dirname, "../../frontend/public", `.${source}`)))
                saved.push(filename)
                images.push(`/api/blog-images/${filename}`)
            }
            await client.query("INSERT INTO blogs (title,content,image,seed_key) VALUES ($1,$2,$3,$4)", [post.title, post.content, images, key])
        }
        await client.query("COMMIT")
        console.log("Starter blog articles are ready; existing articles were preserved.")
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {})
        await Promise.all(saved.map(removeImage))
        throw error
    } finally { client.release() }
}
seed().catch(error => { console.error("Blog seed failed:", error.message); process.exitCode=1 }).finally(() => pool.end())
