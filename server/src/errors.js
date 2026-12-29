// Errors the API sends, always as { error: { code, message } }.

// Throw this in a route. Express passes it to errorHandler below.
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
export const invalid = (message) => new ApiError(400, 'VALIDATION', message)
export const notFound = (what) => new ApiError(404, 'NOT_FOUND', `${what} not found.`)

// Our own startup errors. Their text is written by us and safe to print in full.
export class StartupError extends Error {}

// The last middleware. Express knows it by its four arguments.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err)
  if (!(err instanceof ApiError)) {
    if (err.type === 'entity.too.large') err = invalid('This is too large to save. Try a smaller photo.')
    else if (err.status >= 400 && err.status < 500) err = invalid('The request could not be read.') // e.g. broken JSON
    else {
      console.error(err.stack) // a bug or a lost database: details here, not in the reply
      err = new ApiError(500, 'SERVER_ERROR', 'Something went wrong. Please try again.')
    }
  }
  res.status(err.status).json({ error: { code: err.code, message: err.message } })
}

// A short cause that is safe to print. Never the full message, which can contain an address.
// Anything can be thrown, also null or a plain string, so every step checks what it has.
export function reason(err) {
  try {
    // Redis replies start with their code, such as "WRONGPASS invalid username"
    const firstWord = typeof err?.message === 'string' ? err.message.match(/^[A-Z]{4,}\b/)?.[0] : undefined
    // Only a short code or name counts. Anything with spaces, dots or colons, like an address, is skipped.
    const short = [err?.codeName, err?.code, firstWord, err?.name].find((text) =>
      ['string', 'number'].includes(typeof text) && /^[\w/-]{1,60}$/.test(text))
    return short ?? 'Unknown error' // a numeric code stays a number
  } catch {
    return 'Unknown error' // even reading a property failed
  }
}

// Fails if a promise takes too long, so we never wait forever.
export function withTimeout(promise, ms) {
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('TIMEOUT')), ms)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}
