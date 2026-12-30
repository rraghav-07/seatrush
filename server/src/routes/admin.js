// Admin only: what happened to every seat, and all accounts.
import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { AuditLog } from '../models/AuditLog.js'
import { publicUser, User } from '../models/User.js'

export const adminRoutes = Router()
adminRoutes.use(requireAuth, requireRole('admin'))

adminRoutes.get('/audit', async (req, res) => {
  const entries = await AuditLog.find()
    .sort({ at: -1, _id: -1 }) // two entries can have the same time; the later one has the higher id
    .limit(500)
    // populate() replaces an id with the document it points to, here only the fields we show
    .populate('userId', 'name')
    .populate({ path: 'seatId', select: 'seatNo eventId', populate: { path: 'eventId', select: 'title' } })
    .lean()
  res.json(entries.map(auditView))
})

function auditView({ _id, action, at, bookingId, userId: user, seatId: seat }) {
  return {
    id: _id, action, at, bookingId,
    userId: user?._id ?? null, userName: user?.name ?? 'Unknown user',
    seatId: seat?._id ?? null, seatNo: seat?.seatNo ?? 'Unknown', eventTitle: seat?.eventId?.title ?? 'Unknown event',
  }
}

// The hash is not even read from the database, and publicUser() picks only the five safe fields
adminRoutes.get('/users', async (req, res) => {
  const users = await User.find().select('-passwordHash').sort({ createdAt: 1 })
  res.json(users.map(publicUser))
})
