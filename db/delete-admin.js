// Removes an admin account. Usage: npm run admin:delete -- <username>

require("dotenv").config()
const pool = require("../src/config/db")

const username = (process.argv[2] || "").trim()
pool.query("DELETE FROM admin_users WHERE username = $1", [username])
    .then(({ rowCount }) => console.log(rowCount ? `Admin "${username}" deleted.` : `No admin named "${username}".`))
    .catch(error => {
        console.error(error.message)
        process.exitCode = 1
    })
    .finally(() => pool.end())
