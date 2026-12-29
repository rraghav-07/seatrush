// One sold seat.
import mongoose from 'mongoose'

const { ObjectId } = mongoose.Schema.Types

const bookingSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  eventId: { type: ObjectId, ref: 'Event', required: true },
  seatId: { type: ObjectId, ref: 'Seat', required: true },
  idempotencyKey: { type: String, required: true }, // made by the browser, one per payment attempt
  status: { type: String, enum: ['confirmed'], default: 'confirmed' },
}, { versionKey: false, timestamps: { createdAt: true, updatedAt: false } })

// The same user sending the same key again can never make a second booking
bookingSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
bookingSchema.index({ userId: 1, createdAt: -1 }) // "My bookings", newest first

export const Booking = mongoose.model('Booking', bookingSchema)
