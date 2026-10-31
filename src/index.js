// Import Section

require("dotenv").config()
const app = require("./app")
const pool = require("./config/db")

const port = process.env.PORT || 4000

// PostgreSQL Database Connection

pool.query("SELECT 1")
    .then(() => {
        console.log("Connection Successful")
    })
    .catch((err) => {
        console.log("Connection Unsuccessful:", err.message)
    })

// Server Start

app.listen(port, () => {
    console.log(`http://localhost:${port}`)
})
