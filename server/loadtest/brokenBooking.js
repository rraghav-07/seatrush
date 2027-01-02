// WRONG ON PURPOSE: checks the hold first, and books in a second step.
// It shows the bug that src/services/bookingService.js prevents. Only race.js uses it,
// for test/race.test.js and npm run load:race. The real server has no route to it.
import mongoose from 'mongoose'
import { ApiError } from '../src/errors.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { Booking } from '../src/models/Booking.js'
import { Payment } from '../src/models/Payment.js'
import { Seat } from '../src/models/Seat.js'

// betweenSteps does nothing, unless a test passes its own pause
export async function brokenBook({ userId, seatId, idempotencyKey }, betweenSteps = async () => {}) {
  // Step 1: check the hold
  const seat = await Seat.findOne({ _id: seatId, status: 'held', holdBy: userId, holdExpiresAt: { $gt: new Date() } })
  if (!seat) {
    const mine = await Booking.findOne({ userId, seatId })
    if (mine) return { booking: mine, isNew: false }
    throw new ApiError(409, 'HOLD_EXPIRED', 'Your hold has ended.')
  }

  // THE BUG: the hold can end right here, and someone else can take the seat.
  await betweenSteps(userId)

  // Step 2: book, without checking again. The transaction saves all four writes
  // together, but it does not help, because the check was outside it.
  const bookingId = new mongoose.Types.ObjectId()
  try {
    await mongoose.connection.transaction(async (session) => {
      await Seat.updateOne({ _id: seatId }, { $set: { status: 'booked', bookingId, holdBy: null, holdExpiresAt: null } }, { session })
      await Booking.create([{ _id: bookingId, userId, eventId: seat.eventId, seatId, idempotencyKey }], { session })
      await Payment.create([{ bookingId, amount: seat.price, status: 'mock-paid' }], { session })
      await AuditLog.create([{ action: 'BOOKED', userId, seatId, bookingId }], { session })
    })
  } catch (err) {
    // The same key twice at once. The unique index refuses it, so this is not part of the bug.
    const same = err.code === 11000 && await Booking.findOne({ userId, idempotencyKey })
    if (same) return { booking: same, isNew: false }
    throw err
  }
  return { booking: { id: String(bookingId) }, isNew: true }
}
