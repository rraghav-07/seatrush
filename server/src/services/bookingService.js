// Turns a held seat into a booking, or frees it if the mock payment fails.
import mongoose from 'mongoose'
import { ApiError } from '../errors.js'
import { AuditLog } from '../models/AuditLog.js'
import { Booking } from '../models/Booking.js'
import { Payment } from '../models/Payment.js'
import { Seat } from '../models/Seat.js'
import { findSeat, FREE, freeExpired } from './holdService.js'

// Returns { booking, isNew } or, after a failed payment, { released: true }.
export async function bookSeat({ userId, seatId, idempotencyKey, payOk }) {
  const findSame = () => Booking.findOne({ userId, idempotencyKey })
  const earlier = await findSame()
  if (earlier) return { booking: earlier, isNew: false }

  const bookingId = new mongoose.Types.ObjectId()
  const newState = payOk ? { status: 'booked', bookingId, holdBy: null, holdExpiresAt: null } : FREE
  const lost = new Error('Hold lost or expired')
  try {
    // All four writes are saved together, or none of them.
    // If two transactions touch one seat, MongoDB makes one of them start again.
    await mongoose.connection.transaction(async (session) => {
      // Check the holder and the expiry again: time has passed since the hold
      const seat = await Seat.findOneAndUpdate(
        { _id: seatId, status: 'held', holdBy: userId, holdExpiresAt: { $gt: new Date() } },
        { $set: newState },
        { session },
      )
      if (!seat) throw lost // cancels the transaction

      if (payOk) await Booking.create([{ _id: bookingId, userId, eventId: seat.eventId, seatId, idempotencyKey }], { session })
      await Payment.create([{ bookingId: payOk ? bookingId : null, amount: seat.price, status: payOk ? 'mock-paid' : 'mock-failed' }], { session })
      await AuditLog.create([{ action: payOk ? 'BOOKED' : 'PAYMENT_FAILED', userId, seatId, bookingId: payOk ? bookingId : null }], { session })
    })
  } catch (err) {
    // A double click: the first click may have passed its check in time, but not be saved yet.
    // This update has to wait for it, so the search below then finds its booking.
    // If there is no first click, it only frees this user's own expired hold.
    if (err === lost) await freeExpired({ _id: seatId, holdBy: userId })

    // The same key sent twice at once: the other request may have just booked it.
    // Or this user booked this seat before with another key, for example when the
    // reply was lost and the page was refreshed. Both get the booking they have.
    const same = await findSame() ?? (err === lost && payOk ? await Booking.findOne({ userId, seatId }) : null)
    if (same) return { booking: same, isNew: false }
    throw err === lost ? await whyNotBooked(seatId, userId) : err
  }
  return payOk ? { booking: await Booking.findById(bookingId), isNew: true } : { released: true }
}

// Nothing was booked. This read only picks the right message.
async function whyNotBooked(seatId, userId) {
  const { status, holdBy } = await findSeat(seatId)
  if (status === 'available' || String(holdBy) === userId) return new ApiError(409, 'HOLD_EXPIRED', 'Your hold has ended.')
  return new ApiError(409, 'NOT_HOLDER', 'This seat is held by someone else.')
}
