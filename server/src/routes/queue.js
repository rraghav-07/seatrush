// Join the waiting room of an event, and ask for your place.
import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { requireEvent } from '../services/eventService.js'
import { getPlace, joinQueue } from '../services/waitingRoom.js'

export const queueRoutes = Router()

queueRoutes.post('/:id/queue', requireAuth, requireRole('customer'), async (req, res) => {
  const eventId = await requireEvent(req.params.id)
  res.json({ position: await joinQueue(eventId, req.user.id) })
})

queueRoutes.get('/:id/queue', requireAuth, requireRole('customer'), async (req, res) => {
  const eventId = await requireEvent(req.params.id)
  res.json(await getPlace(eventId, req.user.id))
})
