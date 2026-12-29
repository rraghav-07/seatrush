// Puts expired holds back on sale, so the seat map stays correct.
// Safe even without it: the hold query itself also accepts expired holds.
import { config } from '../config.js'
import { Seat } from '../models/Seat.js'
import { repeat } from '../repeat.js'
import { freeExpired } from './holdService.js'

// One update per seat, not one updateMany: each needs its own audit entry.
export async function sweep() {
  const expired = await Seat.find({ status: 'held', holdExpiresAt: { $lte: new Date() } }).select('_id').limit(500)
  // freeExpired checks the expiry again, in case the seat has changed since
  const results = await Promise.allSettled(expired.map(({ _id }) => freeExpired({ _id })))
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
}

export const startSweeper = () => repeat('Sweeper', config.sweepIntervalMs, sweep)
