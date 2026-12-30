// An organiser's own events and their sales. An admin sees everyone's.
import { Router } from 'express'
import mongoose from 'mongoose'
import { ApiError } from '../errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { Event } from '../models/Event.js'
import { Seat } from '../models/Seat.js'
import { requireEvent } from '../services/eventService.js'

export const organiserRoutes = Router()
organiserRoutes.use(requireAuth, requireRole('organiser', 'admin'))

organiserRoutes.get('/events', async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { organiserId: req.user.id }
  res.json(await Event.find(filter).sort({ startsAt: 1 }))
})

// Adds 1 for each seat with this status
const count = (status) => ({ $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } })

organiserRoutes.get('/events/:id/analytics', async (req, res) => {
  const id = await requireEvent(req.params.id)
  if (req.user.role !== 'admin' && !await Event.exists({ _id: id, organiserId: req.user.id })) {
    throw new ApiError(403, 'FORBIDDEN', 'This event belongs to another organiser.')
  }
  const [sales] = await Seat.aggregate([
    { $match: { eventId: new mongoose.Types.ObjectId(id) } }, // aggregate() does not convert text to an id
    { $group: {
      _id: null, // all seats in one group
      available: count('available'),
      held: count('held'),
      booked: count('booked'),
      bookedValue: { $sum: { $cond: [{ $eq: ['$status', 'booked'] }, '$price', 0] } },
    } },
    { $project: { _id: 0 } },
  ])
  res.json(sales)
})
