// Login tokens (JWT) and role checks.
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { config } from '../config.js'
import { ApiError } from '../errors.js'

// The token carries the user id ("sub") and role, signed with our secret.
export const makeToken = (user) =>
  jwt.sign({ role: user.role }, config.jwtSecret, { subject: user.id, expiresIn: config.jwtExpiresIn })

// Returns { id, role, exp }, or throws. Requests and sockets both use it.
export function readToken(token) {
  try {
    // verify throws if the token is missing, changed or expired
    const { sub, role, exp } = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
    // Every token we make has an end, and belongs to an id from MongoDB
    if (!exp || !mongoose.isObjectIdOrHexString(sub)) throw new Error('Not one of our tokens')
    return { id: sub, role, exp }
  } catch {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in again.')
  }
}

// Reads "Authorization: Bearer <token>" and sets req.user, or answers 401.
export function requireAuth(req, res, next) {
  req.user = readToken(req.headers.authorization?.replace(/^Bearer /, ''))
  next()
}

// Use after requireAuth: requireRole('organiser', 'admin')
export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new ApiError(403, 'FORBIDDEN', 'Your account cannot do this.')
  next()
}
