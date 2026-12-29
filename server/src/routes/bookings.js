// Pay for a held seat, and list your own bookings.
import { Router } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { invalid, notFound } from '../errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { Booking } from '../models/Booking.js'
import { bookSeat } from '../services/bookingService.js'

export const bookingRoutes = Router()

const bookingBody = z.object({
  seatId: z.string(),
  idempotencyKey: z.string().min(1).max(100),
  payOk: z.boolean(), // the mock payment: true succeeds, false fails
})

// populate() replaces the two ids with these fields of the event and the seat
const DETAILS = [
  { path: 'eventId', select: 'title type photo venue startsAt' },
  { path: 'seatId', select: 'seatNo category price' },
]

// The shape in docs/api-changes.md, after populate()
const bookingView = ({ id, status, createdAt, eventId: event, seatId: seat }) => ({
  id, status, createdAt,
  event: { id: event.id, title: event.title, type: event.type, photo: event.photo, venue: event.venue, startsAt: event.startsAt },
  seat: { seatNo: seat.seatNo, category: seat.category, price: seat.price },
})

bookingRoutes.post('/', requireAuth, requireRole('customer'), async (req, res) => {
  const { success, data } = bookingBody.safeParse(req.body)
  if (!success) throw invalid('seatId, idempotencyKey and payOk are required.')
  if (!mongoose.isObjectIdOrHexString(data.seatId)) throw notFound('Seat')

  const { booking, isNew, released } = await bookSeat({ ...data, userId: req.user.id })
  if (released) return res.json({ released: true })
  res.status(isNew ? 201 : 200).json(bookingView(await booking.populate(DETAILS)))
})

bookingRoutes.get('/me', requireAuth, requireRole('customer'), async (req, res) => {
  const bookings = await Booking.find({ userId: req.user.id }).sort({ createdAt: -1 }).populate(DETAILS)
  res.json(bookings.map(bookingView))
})
