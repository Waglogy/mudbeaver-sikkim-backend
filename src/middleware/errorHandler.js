// Postgres error codes caused by bad user input (invalid number, value too long, ...)
const INPUT_ERRORS = new Set(["22P02", "22003", "22001", "23502"])

const notFound = (req, res) => {
    res.status(404).json({ message: "Not Found" })
}

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    const status =
        err.status || (INPUT_ERRORS.has(err.code) ? 400 : 500)
    if (status === 500) console.error(err)
    res.status(status).json({
        message: status === 500 ? "Something broke!" : err.message,
    })
}

module.exports = { notFound, errorHandler }
