// Creates and updates all tables defined in schema.sql (safe to run repeatedly).
// The server runs this on startup; `npm run db:migrate` runs it by hand.

const fs = require("fs")
const path = require("path")
const pool = require("../src/config/db")

// Any fixed number; keeps two server instances starting together from migrating at once
const LOCK_ID = 727121

const migrate = async () => {
    const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8")
    const client = await pool.connect()
    try {
        await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID])
        await client.query(schema)
    } finally {
        await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {})
        client.release()
    }
}

if (require.main === module) {
    migrate()
        .then(() => console.log("Database schema is up to date"))
        .catch((err) => {
            console.error("Migration failed:", err.message)
            process.exitCode = 1
        })
        .finally(() => pool.end())
}

module.exports = migrate
