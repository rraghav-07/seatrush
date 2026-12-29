// Holding and releasing seats. The rule: never read a seat and then write it in
// two steps. One conditional update checks and changes it at the same moment.
import mongoose from 'mongoose'
import { config } from '../config.js'
import { ApiError, notFound, reason } from '../errors.js'
import { AuditLog } from '../models/AuditLog.js'
import { Seat } from '../models/Seat.js'

// --- Shared with naiveHold, bookingService and the sweeper ---

export const holdEnd = () => new Date(Date.now() + config.holdSeconds * 1000)
export const FREE = { status: 'available', holdBy: null, holdExpiresAt: null }

export async function findSeat(id) {
  const seat = mongoose.isObjectIdOrHexString(id) && await Seat.findById(id)
  if (!seat) throw notFound('Seat')
  return seat
}

// The seat is the truth and the log is only history, so a failed log entry
// does not undo a hold. (A booking is stricter: see bookingService.js.)
export async function log(...entries) {
  try {
    await AuditLog.insertMany(entries)
  } catch (err) {
    console.error(`Audit log not written: ${reason(err)}`)
  }
}

export const unavailable = () => new ApiError(409, 'SEAT_UNAVAILABLE', 'This seat was just taken.')

const ownHold = (eventId, userId) =>
  Seat.findOne({ eventId, holdBy: userId, status: 'held', holdExpiresAt: { $gt: new Date() } })

const limitError = (seat) =>
  new ApiError(409, 'HOLD_LIMIT', `You already hold ${seat ? `seat ${seat.seatNo}` : 'a seat for this event'}. Pay for it or release it first.`)

export const holdLimit = async (eventId, userId) => limitError(await ownHold(eventId, userId))

// Frees one expired hold that fits the filter, if there is one.
// The expiry is part of the update, so a hold that is still good is never freed.
export async function freeExpired(filter) {
  const before = await Seat.findOneAndUpdate(
    { ...filter, status: 'held', holdExpiresAt: { $lte: new Date() } },
    { $set: FREE },
    { returnDocument: 'before' },
  )
  if (before) await log({ action: 'EXPIRED', userId: before.holdBy, seatId: before._id })
}

// --- Hold and release ---

export async function holdSeat(seatId, userId) {
  const { eventId, seatNo } = await findSeat(seatId) // these never change, so reading them first is safe
  await freeExpired({ eventId, holdBy: userId }) // our own old hold must not block us

  const holdExpiresAt = holdEnd()
  let before // the seat as it was just before our update
  try {
    before = await Seat.findOneAndUpdate(
      { _id: seatId, $or: [
        { status: 'available' },
        { status: 'held', holdExpiresAt: { $lte: new Date() } }, // expired, but not swept yet
      ] },
      { $set: { status: 'held', holdBy: userId, holdExpiresAt } },
      { returnDocument: 'before' },
    )
  } catch (err) {
    // The unique { eventId, holdBy } index: our other request won a different seat
    if (err.code === 11000) throw await holdLimit(eventId, userId)
    throw err
  }

  if (!before) {
    // Refused already. This read only picks the right message.
    const own = await ownHold(eventId, userId)
    throw own ? limitError(own) : unavailable()
  }

  const entries = [{ action: 'HELD', userId, seatId }]
  // We took over someone's expired hold, so log its end first
  if (before.status === 'held') entries.unshift({ action: 'EXPIRED', userId: before.holdBy, seatId })
  await log(...entries)
  return { seatNo, holdExpiresAt }
}

export async function releaseSeat(seatId, userId) {
  await findSeat(seatId) // NOT_FOUND if there is no such seat
  const seat = await Seat.findOneAndUpdate({ _id: seatId, status: 'held', holdBy: userId }, { $set: FREE })
  if (!seat) throw new ApiError(409, 'NOT_HOLDER', 'You are not holding this seat.')
  await log({ action: 'RELEASED', userId, seatId })
}
