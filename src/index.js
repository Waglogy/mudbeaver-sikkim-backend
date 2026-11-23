// Import Section

require("dotenv").config()
const app = require("./app")
const migrate = require("../db/migrate")

const port = process.env.PORT || 4000

// Bring the database schema up to date, then start the server. If the database
// can't be reached or the schema fails, exit so the container is restarted.

migrate()
    .then(() => {
        console.log("Database schema is up to date")
        app.listen(port, () => {
            console.log(`http://localhost:${port}`)
        })
    })
    .catch((err) => {
        console.error("Database migration failed:", err.message)
        process.exit(1)
    })
