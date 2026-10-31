// Creates all tables defined in schema.sql (safe to run repeatedly)

const fs = require("fs")
const path = require("path")
const pool = require("../src/config/db")

const migrate = async () => {
    const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8")
    try {
        await pool.query(schema)
        console.log("Database schema is up to date")
    } catch (err) {
        console.error("Migration failed:", err.message)
        process.exitCode = 1
    } finally {
        await pool.end()
    }
}

migrate()
