// POST /auth/register and POST /auth/login
import bcrypt from 'bcrypt'
import { Router } from 'express'
import { z } from 'zod'
import { ApiError, invalid } from '../errors.js'
import { makeToken } from '../middleware/auth.js'
import { publicUser, User } from '../models/User.js'

export const authRoutes = Router()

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
  const { success, data } = loginBody.safeParse(req.body)
  const user = success && await User.findOne({ email: data.email.toLowerCase() })
  const correct = user && await bcrypt.compare(data.password, user.passwordHash)
  // One message for both cases, so it does not say which emails exist
  if (!correct) throw new ApiError(401, 'UNAUTHENTICATED', 'Wrong email or password.')
  res.json({ token: makeToken(user), user: publicUser(user) })
})
