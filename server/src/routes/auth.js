// POST /auth/register and POST /auth/login
import bcrypt from 'bcrypt'
import { Router } from 'express'
import { z } from 'zod'
import { ApiError, invalid } from '../errors.js'
import { makeToken } from '../middleware/auth.js'
import { visitorAddress } from '../middleware/visitorAddress.js'
import { publicUser, User } from '../models/User.js'
import { giveBack, loginCounters, signupCounters, takePlace } from '../services/rateLimit.js'

export const authRoutes = Router()

// Takes a place, or answers 429 and says when to try again
async function limit(res, counters, problem) {
  const seconds = await takePlace(counters)
  if (seconds === 0) return
  const minutes = Math.ceil(seconds / 60)
  res.set('Retry-After', String(seconds))
  throw new ApiError(429, 'TOO_MANY_REQUESTS', `${problem} Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`)
}

const registerBody = z.object({
  name: z.string().trim().min(1),
  email: z.string().regex(/^\S+@\S+\.\S+$/),
  // bcrypt ignores everything after 72 bytes, so refuse longer passwords
  password: z.string().min(8).refine((text) => Buffer.byteLength(text) <= 72),
})
// Only text gets through. An object such as { "$gt": "" } could change the query.
const loginBody = z.object({ email: z.string(), password: z.string() })

authRoutes.post('/register', async (req, res) => {
  const { success, data } = registerBody.safeParse(req.body)
  if (!success) throw invalid('Check your name and email. The password needs 8 to 72 characters.')
  const { name, email, password } = data
  // Every well-filled form counts, also if the email exists: each one costs a slow password hash
  await limit(res, signupCounters(visitorAddress(req)), 'Too many new accounts from your network.')
  try {
    // The role is always customer. Other accounts come from the seed script.
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10) })
    res.status(201).json({ user: publicUser(user), token: makeToken(user) })
  } catch (err) {
    // 11000 = the unique email index refused it. Checking first would leave a gap.
    if (err.code === 11000) throw invalid('An account with this email already exists.')
    throw err
  }
})

authRoutes.post('/login', async (req, res) => {
  // The limit and the lookup use this same text, so "A@x.com" and "a@x.com" share one counter
  const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : null
  const counters = loginCounters(visitorAddress(req), email)
  await limit(res, counters, 'Too many wrong passwords.')

  let user
  let correct
  try {
    const { success, data } = loginBody.safeParse(req.body)
    user = success && await User.findOne({ email })
    correct = user && await bcrypt.compare(data.password, user.passwordHash)
  } catch (err) {
    await giveBack(counters) // our problem, e.g. a lost database, and not a wrong password
    throw err
  }
  // One message for both cases, so it does not say which emails exist
  if (!correct) throw new ApiError(401, 'UNAUTHENTICATED', 'Wrong email or password.')
  await giveBack(counters) // only wrong passwords count
  res.json({ token: makeToken(user), user: publicUser(user) })
})
