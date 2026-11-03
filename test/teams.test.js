const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const os = require("node:os")
const path = require("node:path")
const crypto = require("node:crypto")
require("dotenv").config()

test("protected team CRUD, WebP storage and public visibility", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mb-teams-"))
    const schema = `teams_test_${crypto.randomBytes(6).toString("hex")}`
    process.env.TEAM_UPLOAD_DIR = directory
    const adminUser = { username: "test-admin", password: crypto.randomBytes(24).toString("hex") }
    process.env.CORS_ORIGIN = "http://localhost:3000"
    const pool = require("../src/config/db")
    // Every application connection is isolated from the user's tables.
    pool.options.options = `-c search_path=${schema}`
    await pool.query(`CREATE SCHEMA ${schema}`)
    let server
    try {
        await pool.query(await fs.readFile(path.join(__dirname, "../db/schema.sql"), "utf8"))
        const { hashPassword } = require("../src/utils/password")
        await pool.query("INSERT INTO admin_users (username, password_hash) VALUES ($1, $2)", [adminUser.username, await hashPassword(adminUser.password)])
        const app = require("../src/app")
        server = app.listen(0)
        await new Promise(resolve => server.once("listening", resolve))
        const base = `http://127.0.0.1:${server.address().port}/api`
        const headers = { Origin: "http://localhost:3000", "X-Admin-Request": "1" }
        const call = (route, options = {}) => fetch(base + route, { ...options, headers: { ...headers, ...options.headers } })
        assert.equal((await call("/admin/teams")).status, 401)
        assert.equal((await call("/admin/teams", { method: "POST" })).status, 401)
        assert.equal((await call("/admin/login", { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403)
        const login = body => call("/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        assert.equal((await login({ username: "test-admin", password: "wrong" })).status, 401)
        const signedIn = await login({ username: adminUser.username, password: adminUser.password })
        assert.equal(signedIn.status, 200)
        const cookie = signedIn.headers.get("set-cookie").split(";")[0]
        assert.match(signedIn.headers.get("set-cookie"), /HttpOnly/)
        assert.match(signedIn.headers.get("set-cookie"), /SameSite=Strict/)
        const admin = (route, options = {}) => call(route, { ...options, headers: { ...options.headers, Cookie: cookie } })
        assert.equal((await admin("/admin/session")).status, 200)
        const sharp = require("sharp")
        const photo = await sharp({ create: { width: 24, height: 36, channels: 3, background: "#964b00" } }).png().toBuffer()
        const form = (overrides = {}, image = photo) => {
            const data = new FormData()
            const values = { name: "Test Artisan", role: "Architect", bio: "Earth & bamboo", sort_order: "10", featured: "true", ...overrides }
            Object.entries(values).forEach(([key, value]) => data.set(key, value))
            if (image) data.set("image", new Blob([image], { type: "image/png" }), "portrait.png")
            return data
        }
        assert.equal((await admin("/admin/teams", { method: "POST", body: form({ name: "" }) })).status, 400)
        assert.equal((await admin("/admin/teams", { method: "POST", body: form({}, Buffer.from("not an image")) })).status, 400)
        assert.equal((await admin("/admin/teams", { method: "POST", body: form({}, Buffer.alloc(8 * 1024 * 1024 + 1)) })).status, 400)
        assert.deepEqual(await fs.readdir(directory), [])
        const created = await admin("/admin/teams", { method: "POST", body: form() })
        assert.equal(created.status, 201)
        const member = await created.json()
        assert.equal(member.name, "Test Artisan")
        assert.match(member.image_url, /\.webp$/)
        const files = await fs.readdir(directory)
        assert.equal(files.length, 1)
        assert.equal((await sharp(path.join(directory, files[0])).metadata()).format, "webp")
        const served = await call(member.image_url.replace("/api", ""))
        assert.equal(served.headers.get("content-type"), "image/webp")
        assert.equal((await (await call("/teams?featured=true")).json()).length, 1)
        const changed = await admin(`/admin/teams/${member.id}`, { method: "PUT", body: form({ name: "Updated Artisan", featured: "false" }, null) })
        assert.equal(changed.status, 200)
        assert.equal((await changed.json()).image_url, member.image_url)
        assert.equal((await (await call("/teams?featured=true")).json()).length, 0)
        assert.equal((await (await call("/teams")).json())[0].name, "Updated Artisan")
        const replacement = await admin(`/admin/teams/${member.id}`, { method: "PUT", body: form() })
        assert.equal(replacement.status, 200)
        assert.notEqual((await replacement.json()).image_url, member.image_url)
        assert.equal((await fs.readdir(directory)).length, 1)
        await assert.rejects(fs.access(path.join(directory, files[0])))
        const second = await (await admin("/admin/teams", { method: "POST", body: form({ name: "Second Artisan", sort_order: "20" }) })).json()
        const order = ids => admin("/admin/teams/order", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) })
        assert.equal((await order([second.id])).status, 409)
        assert.equal((await order([second.id, second.id])).status, 400)
        assert.equal((await order([second.id, member.id])).status, 200)
        assert.deepEqual((await (await call("/teams")).json()).map(item => item.name), ["Second Artisan", "Test Artisan"])
        assert.equal((await (await call("/teams?featured=true")).json())[0].name, "Second Artisan")
        assert.equal((await admin(`/admin/teams/${second.id}`, { method: "DELETE" })).status, 200)
        assert.equal((await admin("/admin/teams/999999", { method: "PUT", body: form() })).status, 404)
        assert.equal((await fs.readdir(directory)).length, 1)
        assert.equal((await admin("/admin/teams/abc", { method: "DELETE" })).status, 400)
        assert.equal((await admin(`/admin/teams/${member.id}`, { method: "DELETE" })).status, 200)
        assert.deepEqual(await fs.readdir(directory), [])
        assert.equal((await (await call("/teams")).json()).length, 0)
        assert.equal((await admin(`/admin/teams/${member.id}`, { method: "DELETE" })).status, 404)
        assert.equal((await admin("/admin/logout", { method: "POST" })).status, 200)
        assert.equal((await admin("/admin/session")).status, 401)
    } finally {
        if (server) await new Promise(resolve => server.close(resolve))
        await pool.query(`DROP SCHEMA ${schema} CASCADE`)
        await pool.end()
        await fs.rm(directory, { recursive: true, force: true })
    }
})
