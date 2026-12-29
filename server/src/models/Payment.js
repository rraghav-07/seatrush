// One mock payment. No real money ever moves.
import mongoose from 'mongoose'

const paymentSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', default: null }, // null if it failed
  amount: { type: Number, required: true },
  status: { type: String, enum: ['mock-paid', 'mock-failed'], required: true },
}, { versionKey: false, timestamps: { createdAt: true, updatedAt: false } })

export const Payment = mongoose.model('Payment', paymentSchema)
