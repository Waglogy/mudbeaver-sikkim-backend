const crypto = require("node:crypto")
const { promisify } = require("node:util")

const scrypt = promisify(crypto.scrypt)
const KEYLEN = 64
const MIN_LENGTH = 12
const MAX_LENGTH = 256

// Stored as "scrypt$<salt>$<hash>" (base64)
async function hashPassword(password) {
    const salt = crypto.randomBytes(16)
    const hash = await scrypt(password, salt, KEYLEN)
    return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`
}
async function verifyPassword(password, stored) {
    const [scheme, salt, hash] = String(stored || "").split("$")
    if (scheme !== "scrypt" || !salt || !hash) return false
    const expected = Buffer.from(hash, "base64")
    const actual = await scrypt(String(password || "").slice(0, MAX_LENGTH), Buffer.from(salt, "base64"), expected.length)
    return crypto.timingSafeEqual(actual, expected)
}
module.exports = { hashPassword, verifyPassword, MIN_LENGTH, MAX_LENGTH }
