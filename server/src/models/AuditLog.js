// The history of every seat: who did what, and when.
import mongoose from 'mongoose'

const { ObjectId } = mongoose.Schema.Types

const auditSchema = new mongoose.Schema({
  action: { type: String, enum: ['HELD', 'RELEASED', 'EXPIRED', 'PAYMENT_FAILED', 'BOOKED'], required: true },
  userId: { type: ObjectId, ref: 'User' },
  seatId: { type: ObjectId, ref: 'Seat', required: true },
  bookingId: { type: ObjectId, ref: 'Booking', default: null },
  at: { type: Date, default: Date.now },
}, { versionKey: false, collection: 'audit_logs' })

auditSchema.index({ at: -1, _id: -1 }) // newest first, in the same order as the admin page's query

export const AuditLog = mongoose.model('AuditLog', auditSchema)
