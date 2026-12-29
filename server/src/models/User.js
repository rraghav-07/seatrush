// One account. The password itself is never stored, only its bcrypt hash.
import mongoose from 'mongoose'

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, lowercase: true }, // so A@x.com and a@x.com are one account
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['customer', 'organiser', 'admin'], default: 'customer' },
}, { versionKey: false, timestamps: { createdAt: true, updatedAt: false } })

userSchema.index({ email: 1 }, { unique: true })

export const User = mongoose.model('User', userSchema)

// What the API may show of a user: never passwordHash
export const publicUser = ({ id, name, email, role, createdAt }) => ({ id, name, email, role, createdAt })
