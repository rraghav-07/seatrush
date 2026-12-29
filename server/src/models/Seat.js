// One document per seat per event, so MongoDB can change one seat atomically.
import mongoose from 'mongoose'

const { ObjectId } = mongoose.Schema.Types

const seatSchema = new mongoose.Schema({
  eventId: { type: ObjectId, ref: 'Event', required: true },
  seatNo: { type: String, required: true }, // e.g. "A12"
  category: { type: String, required: true },
  price: { type: Number, required: true },
  status: { type: String, enum: ['available', 'held', 'booked'], default: 'available' },
  holdBy: { type: ObjectId, ref: 'User', default: null },
  holdExpiresAt: { type: Date, default: null },
  bookingId: { type: ObjectId, ref: 'Booking', default: null },
}, { versionKey: false })

seatSchema.index({ eventId: 1, seatNo: 1 }, { unique: true })
// For finding expired holds. Never a TTL index: that would delete the seats.
seatSchema.index({ status: 1, holdExpiresAt: 1 })
// One held seat per user per event. Only held seats are in this index.
seatSchema.index({ eventId: 1, holdBy: 1 }, { unique: true, partialFilterExpression: { status: 'held' } })

export const Seat = mongoose.model('Seat', seatSchema)
