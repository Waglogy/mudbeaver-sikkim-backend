// Creates an admin account, or resets the password of an existing one.
// Usage: npm run admin:create -- <username>   (prompts for the password)
// In production: docker exec -it mudbeaver-backend node db/create-admin.js <username>

require("dotenv").config()
const readline = require("node:readline")
const pool = require("../src/config/db")
const { hashPassword, MIN_LENGTH, MAX_LENGTH } = require("../src/utils/password")

function askHidden(question) {
    return new Promise(resolve => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
        rl._writeToOutput = text => { if (text.includes(question)) process.stdout.write(question) }
        rl.question(question, answer => {
            rl.close()
            process.stdout.write("\n")
            resolve(answer)
        })
    })
}
async function readPassword() {
    if (!process.stdin.isTTY) {
        // Piped input: first line is the password
        let input = ""
        for await (const chunk of process.stdin) input += chunk
        return input.split(/\r?\n/)[0]
    }
    const password = await askHidden("Password: ")
    if (password !== await askHidden("Repeat password: ")) throw new Error("Passwords do not match.")
    return password
}
async function main() {
    const username = (process.argv[2] || "").trim()
    if (!/^[A-Za-z0-9._@-]{3,64}$/.test(username)) throw new Error("Usage: node db/create-admin.js <username> (3-64 letters, digits, . _ @ -)")
    const password = await readPassword()
    if (password.length < MIN_LENGTH || password.length > MAX_LENGTH) throw new Error(`Password must be ${MIN_LENGTH}-${MAX_LENGTH} characters.`)
    const { rows } = await pool.query(
        `INSERT INTO admin_users (username, password_hash) VALUES ($1, $2)
         ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = NOW()
         RETURNING (xmax = 0) AS created`,
        [username, await hashPassword(password)]
    )
    console.log(rows[0].created ? `Admin "${username}" created.` : `Password updated for admin "${username}".`)
}
main()
    .catch(error => {
        console.error(error.message)
        process.exitCode = 1
    })
    .finally(() => pool.end())
