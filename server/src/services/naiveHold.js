// WRONG ON PURPOSE: the baseline that shows the bug holdService.js prevents.
// It is off unless NAIVE_ROUTES=true. Never turn it on for real sales.
import { Seat } from '../models/Seat.js'
import { findSeat, holdEnd, holdLimit, log, unavailable } from './holdService.js'

export async function naiveHold(seatId, userId) {
  const seat = await findSeat(seatId) // step 1: read
  const taken = seat.status === 'booked' || (seat.status === 'held' && seat.holdExpiresAt > new Date())
  if (taken) throw unavailable()

  // THE BUG: another request can read the same "available" seat right here.
  // Then both write, both users get a 200, and the last write wins: a double hold.

  const holdExpiresAt = holdEnd()
  try {
    await Seat.updateOne({ _id: seatId }, { $set: { status: 'held', holdBy: userId, holdExpiresAt } }) // step 2: write
  } catch (err) {
    // This user already holds another seat of the event. Not part of the bug.
    if (err.code === 11000) throw await holdLimit(seat.eventId, userId)
    throw err
  }
  await log({ action: 'HELD', userId, seatId })
  return { seatNo: seat.seatNo, holdExpiresAt }
}
