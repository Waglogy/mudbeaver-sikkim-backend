const pool = require("../config/db")

const get = async (key, fallback) => {
    const { rows } = await pool.query(
        "SELECT value FROM site_settings WHERE key = $1",
        [key],
    )
    return rows.length ? rows[0].value : fallback
}

const set = async (key, value) => {
    const { rows } = await pool.query(
        `INSERT INTO site_settings (key, value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
         RETURNING value, updated_at`,
        [key, JSON.stringify(value)],
    )
    return rows[0]
}

const isInternshipOpen = async () => (await get("internship_open", true)) === true

// Internship pricing, managed in the admin workspace: applicant categories and
// fee options (e.g. with or without food & lodging), with a price in rupees for
// each category and option. Ids are stored on applications, so they never change.
const DEFAULT_PRICING = {
    categories: [
        { id: "institute", label: "Student", ask_institution: true, prices: { training: 4500, stay: 12500 } },
        { id: "professional", label: "Working professional", ask_institution: false, prices: { training: 5500, stay: 13500 } },
        { id: "enthusiast", label: "Natural building / sustainability enthusiast", ask_institution: false, prices: { training: 5000, stay: 13000 } },
    ],
    options: [
        { id: "training", label: "Training only", note: "No food & lodging" },
        { id: "stay", label: "Training with food & lodging", note: "Food and accommodation during the training" },
    ],
}

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const text = (value, max) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "").slice(0, max)

// Returns clean pricing, or an error message when the input isn't valid
function parsePricing(input) {
    const options = Array.isArray(input?.options) ? input.options : []
    const categories = Array.isArray(input?.categories) ? input.categories : []
    if (!options.length || options.length > 10) return { error: "Add between 1 and 10 fee options." }
    if (!categories.length || categories.length > 20) return { error: "Add between 1 and 20 categories." }
    const clean = { options: [], categories: [] }
    const seen = new Set()
    for (const option of options) {
        const label = text(option?.label, 80)
        if (!ID.test(option?.id || "") || seen.has(option.id)) return { error: "Each fee option needs a unique id." }
        if (!label) return { error: "Give every fee option a name." }
        seen.add(option.id)
        clean.options.push({ id: option.id, label, note: text(option?.note, 160) })
    }
    seen.clear()
    for (const category of categories) {
        const label = text(category?.label, 120)
        if (!ID.test(category?.id || "") || seen.has(category.id)) return { error: "Each category needs a unique id." }
        if (!label) return { error: "Give every category a name." }
        seen.add(category.id)
        const prices = {}
        for (const option of clean.options) {
            const value = category?.prices?.[option.id]
            if (!Number.isInteger(value) || value < 1 || value > 500000)
                return { error: `Enter every price for ${label} as a whole number of rupees between 1 and 5,00,000.` }
            prices[option.id] = value
        }
        clean.categories.push({ id: category.id, label, ask_institution: category?.ask_institution === true, prices })
    }
    return { pricing: clean }
}

// Saved pricing, or the defaults until an admin saves it
const getInternshipPricing = async () => parsePricing(await get("internship_pricing", null)).pricing || DEFAULT_PRICING

module.exports = { get, set, isInternshipOpen, getInternshipPricing, parsePricing }
