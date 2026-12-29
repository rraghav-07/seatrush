// Login tokens (JWT) and role checks.
import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { ApiError } from '../errors.js'

// The token carries the user id ("sub") and role, signed with our secret.
export const makeToken = (user) =>
  jwt.sign({ role: user.role }, config.jwtSecret, { subject: user.id, expiresIn: config.jwtExpiresIn })

// Reads "Authorization: Bearer <token>" and sets req.user, or answers 401.
export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer /, '')
  try {
    // verify throws if the token is missing, changed or expired
    const { sub, role } = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
    req.user = { id: sub, role }
  } catch {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in again.')
  }
  next()
}

// Use after requireAuth: requireRole('organiser', 'admin')
export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new ApiError(403, 'FORBIDDEN', 'Your account cannot do this.')
  next()
}
