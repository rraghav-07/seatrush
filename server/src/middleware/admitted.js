// The waiting room check. Use after requireAuth and requireRole.
import { ApiError } from '../errors.js'
import { requireEvent } from '../services/eventService.js'
import { findSeat } from '../services/holdService.js'
import { isAdmitted } from '../services/waitingRoom.js'

async function check(eventId, userId) {
  if (!await isAdmitted(eventId, userId)) throw new ApiError(403, 'NOT_ADMITTED', 'Join the queue first.')
}

// For /events/:id/...
export async function admittedToEvent(req, res, next) {
  await check(await requireEvent(req.params.id), req.user.id)
  next()
}

// For /seats/:id/...: the seat tells us the event
export async function admittedToSeat(req, res, next) {
  const { eventId } = await findSeat(req.params.id)
  await check(String(eventId), req.user.id)
  next()
}
