const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const os = require("node:os")
const path = require("node:path")
const crypto = require("node:crypto")
require("dotenv").config()

test("design follow-up form admin, follow-up link and client answers", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mb-followup-"))
    const schema = `followup_test_${crypto.randomBytes(6).toString("hex")}`
    process.env.FOLLOWUP_UPLOAD_DIR = directory
    process.env.CORS_ORIGIN = "http://localhost:3000"
    // Never send real email from a test, whatever .env says. Empty, not deleted:
    // the app loads .env again later, and dotenv only skips keys that are set.
    for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) process.env[key] = ""
    const adminUser = { username: "test-admin", password: crypto.randomBytes(24).toString("hex") }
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
        const json = (route, method, body, extra = {}) => call(route, { method, headers: { "Content-Type": "application/json", ...extra }, body: JSON.stringify(body) })

        assert.equal((await call("/admin/followup")).status, 401)
        const signedIn = await json("/admin/login", "POST", adminUser)
        const cookie = signedIn.headers.get("set-cookie").split(";")[0]
        const admin = (route, options = {}) => call(route, { ...options, headers: { ...options.headers, Cookie: cookie } })
        const adminJson = (route, method, body) => json(route, method, body, { Cookie: cookie })

        // The six starting sections are seeded once
        let form = await (await admin("/admin/followup")).json()
        assert.deepEqual(form.map(section => section.title), ["Excavation & foundation", "Wall work / technique", "Roof system", "Plaster & finishing", "Electricals & plumbing", "Tiles"])
        const [foundation, wall, roof, , , tiles] = form

        const sharp = require("sharp")
        const picture = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#964b00" } }).png().toBuffer()
        const body = (values, image = picture) => {
            const data = new FormData()
            Object.entries(values).forEach(([key, value]) => data.set(key, value))
            if (image) data.set("image", new Blob([image], { type: "image/png" }), "picture.png")
            return data
        }
        const post = (route, values, image) => admin(route, { method: "POST", body: body(values, image) })
        const put = (route, values, image) => admin(route, { method: "PUT", body: body(values, image) })

        // Sections: validation, pictures stored as WebP and served publicly
        assert.equal((await post("/admin/followup/sections", { title: " " })).status, 400)
        assert.equal((await post("/admin/followup/sections", { title: "Stone work", info: "x".repeat(1501) })).status, 400)
        assert.equal((await post("/admin/followup/sections", { title: "Stone work" }, Buffer.from("not an image"))).status, 400)
        assert.deepEqual(await fs.readdir(directory), [])
        const created = await post("/admin/followup/sections", { title: "Stone work", info: "Dry stone and rubble masonry." })
        assert.equal(created.status, 201)
        form = await created.json()
        const stone = form.at(-1)
        assert.equal(stone.title, "Stone work")
        assert.match(stone.image_url, /^\/api\/followup-images\/[a-f0-9-]+\.webp$/)
        const [firstFile] = await fs.readdir(directory)
        assert.equal((await sharp(path.join(directory, firstFile)).metadata()).format, "webp")
        assert.equal((await call(stone.image_url.replace("/api", ""))).headers.get("content-type"), "image/webp")

        // Options: add, reorder, edit, remove a picture
        assert.equal((await post("/admin/followup/sections/999999/options", { title: "Nowhere" }, null)).status, 404)
        await post(`/admin/followup/sections/${wall.id}/options`, { title: "Rammed earth", info: "Compacted earth walls." })
        await post(`/admin/followup/sections/${wall.id}/options`, { title: "Cob" }, null)
        form = await (await post(`/admin/followup/sections/${roof.id}/options`, { title: "Green roof" }, null)).json()
        const [rammed, cob] = form.find(section => section.id === wall.id).options
        const [greenRoof] = form.find(section => section.id === roof.id).options
        assert.equal(rammed.title, "Rammed earth")
        assert.equal(cob.image_url, null)
        const optionOrder = ids => adminJson(`/admin/followup/sections/${wall.id}/options/order`, "PUT", { ids })
        assert.equal((await optionOrder([cob.id])).status, 409)
        assert.equal((await optionOrder([cob.id, cob.id])).status, 400)
        const reordered = await optionOrder([cob.id, rammed.id])
        assert.equal(reordered.status, 200)
        assert.deepEqual((await reordered.json()).find(section => section.id === wall.id).options.map(option => option.title), ["Cob", "Rammed earth"])
        const rammedFile = rammed.image_url.split("/").pop()
        const edited = await put(`/admin/followup/options/${rammed.id}`, { title: "Rammed earth walls", info: "Compacted earth.", remove_image: "true" }, null)
        assert.equal(edited.status, 200)
        const editedOption = (await edited.json()).find(section => section.id === wall.id).options[1]
        assert.equal(editedOption.title, "Rammed earth walls")
        assert.equal(editedOption.image_url, null)
        await assert.rejects(fs.access(path.join(directory, rammedFile)))
        assert.equal((await put("/admin/followup/options/999999", { title: "Gone" }, null)).status, 404)

        // Replacing a section picture removes the old file
        const stoneFile = stone.image_url.split("/").pop()
        const replaced = (await (await put(`/admin/followup/sections/${stone.id}`, { title: "Stone work", info: "" })).json()).find(section => section.id === stone.id)
        assert.notEqual(replaced.image_url, stone.image_url)
        await assert.rejects(fs.access(path.join(directory, stoneFile)))
        assert.equal((await fs.readdir(directory)).length, 1)

        const sectionIds = form.map(section => section.id)
        assert.equal((await adminJson("/admin/followup/sections/order", "PUT", { ids: sectionIds.slice(1) })).status, 409)
        const sectionOrder = await adminJson("/admin/followup/sections/order", "PUT", { ids: [...sectionIds].reverse() })
        assert.equal(sectionOrder.status, 200)
        assert.equal((await sectionOrder.json())[0].title, "Stone work")
        await adminJson("/admin/followup/sections/order", "PUT", { ids: sectionIds })

        // A brief and its separate follow-up link
        const brief = await (await adminJson("/admin/client-briefs", "POST", { name: "Test Client" })).json()
        assert.match(brief.followup_link, /^\/follow-up\/[a-f0-9]{32}$/)
        assert.equal(brief.followup_status, "pending")
        const token = brief.followup_link.split("/").pop()
        assert.equal((await call("/followups/not-a-token")).status, 404)
        assert.equal((await call(`/followups/${"0".repeat(32)}`)).status, 404)
        let view = await (await call(`/followups/${token}`)).json()
        assert.equal(view.status, "pending")
        assert.equal(view.form, null)
        assert.equal(view.brief, null)
        const answer = selection => json(`/followups/${token}`, "POST", selection)
        assert.equal((await answer({ sections: [{ id: tiles.id, options: [] }] })).status, 409)
        assert.equal((await admin(`/admin/client-briefs/${brief.id}/followup/email`, { method: "POST" })).status, 409)

        // The client sends their brief; the follow-up opens with it
        const briefAnswers = new URLSearchParams({ username: "Test Client", email: "client@example.com", phone: "919876543210", address: "Gangtok", site_details: "Sloped land", category: "Home", plot_area: "500", area: "1200", budget: "2500000", services: "Design", message: "A small earth house." })
        assert.equal((await call(`/client-briefs/${brief.link.split("/").pop()}`, { method: "POST", body: briefAnswers })).status, 200)
        view = await (await call(`/followups/${token}`)).json()
        assert.equal(view.brief.address, "Gangtok")
        assert.deepEqual(view.brief.files, [])
        assert.equal(view.form.length, 7)
        assert.equal((await call(`/followups/${token}`)).headers.get("cache-control"), "no-store")

        // Email needs SMTP, which the test has none of: refused, nothing recorded
        assert.equal((await admin(`/admin/client-briefs/${brief.id}/followup/email`, { method: "POST" })).status, 503)
        assert.equal((await admin(`/admin/client-briefs/${brief.id}/followup/email`, { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403)

        // Checks on the client's answers
        assert.equal((await answer({ sections: [] })).status, 400)
        assert.equal((await answer({ sections: [{ id: tiles.id, options: "all" }] })).status, 400)
        assert.equal((await answer({ sections: [{ id: tiles.id, options: [] }, { id: tiles.id, options: [] }] })).status, 400)
        assert.equal((await answer({ sections: [{ id: tiles.id, options: [] }], note: "x".repeat(2001) })).status, 400)
        const stale = await answer({ sections: [{ id: 999999, options: [] }] })
        assert.equal(stale.status, 409)
        assert.equal((await stale.json()).form.length, 7)
        assert.equal((await answer({ sections: [{ id: tiles.id, options: [cob.id] }] })).status, 409)

        const sent = await answer({ sections: [{ id: tiles.id, options: [] }, { id: wall.id, options: [rammed.id, cob.id] }, { id: roof.id, options: [] }], note: "  Stone plinth if possible.  " })
        assert.equal(sent.status, 200)
        assert.equal((await answer({ sections: [{ id: tiles.id, options: [] }] })).status, 409)

        // Saved with titles in the form's order; roof had options but none chosen
        const saved = () => admin("/admin/client-briefs").then(response => response.json()).then(list => list.find(item => item.id === brief.id))
        let row = await saved()
        assert.equal(row.followup_status, "submitted")
        assert.equal(row.followup_emailed_at, null)
        assert.deepEqual(row.followup, {
            sections: [
                { id: wall.id, title: "Wall work / technique", advise: false, options: [{ id: cob.id, title: "Cob" }, { id: rammed.id, title: "Rammed earth walls" }] },
                { id: roof.id, title: "Roof system", advise: true, options: [] },
                { id: tiles.id, title: "Tiles", advise: false, options: [] },
            ],
            note: "Stone plinth if possible.",
        })
        assert.equal((await (await call(`/followups/${token}`)).json()).form, null)
        assert.equal((await admin(`/admin/client-briefs/${brief.id}/followup/email`, { method: "POST" })).status, 409)

        // Deleting a section (and its options) doesn't change what the client chose
        assert.equal((await admin(`/admin/followup/sections/${wall.id}`, { method: "DELETE" })).status, 200)
        assert.equal((await admin(`/admin/followup/options/${greenRoof.id}`, { method: "DELETE" })).status, 200)
        assert.equal((await admin(`/admin/followup/options/${greenRoof.id}`, { method: "DELETE" })).status, 404)
        row = await saved()
        assert.equal(row.followup.sections[0].options[1].title, "Rammed earth walls")

        // Reopened, the client can answer again with the same link
        assert.equal((await admin("/admin/client-briefs/999999/followup/reopen", { method: "POST" })).status, 404)
        assert.equal((await (await admin(`/admin/client-briefs/${brief.id}/followup/reopen`, { method: "POST" })).json()).followup_status, "pending")
        assert.equal((await answer({ sections: [{ id: foundation.id, options: [] }] })).status, 200)
        assert.deepEqual((await saved()).followup.sections.map(section => section.title), ["Excavation & foundation"])

        // Deleting the brief ends the follow-up link; deleting sections removes their pictures
        assert.equal((await admin(`/admin/client-briefs/${brief.id}`, { method: "DELETE" })).status, 200)
        assert.equal((await call(`/followups/${token}`)).status, 404)
        assert.equal((await admin(`/admin/followup/sections/${stone.id}`, { method: "DELETE" })).status, 200)
        assert.deepEqual(await fs.readdir(directory), [])
    } finally {
        if (server) await new Promise(resolve => server.close(resolve))
        await pool.query(`DROP SCHEMA ${schema} CASCADE`)
        await pool.end()
        await fs.rm(directory, { recursive: true, force: true })
    }
})
