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

// A short cause that is safe to print, without addresses or passwords.
// Redis replies start with their code, such as "WRONGPASS invalid username".
export const reason = (err) => err.codeName ?? err.code ?? err.message.match(/^[A-Z]{4,}\b/)?.[0] ?? err.name

// Fails if a promise takes too long, so we never wait forever.
export function withTimeout(promise, ms) {
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('TIMEOUT')), ms)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}
