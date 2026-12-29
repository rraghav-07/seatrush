// Events, and the seat list of an event.
import { Router } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { invalid, notFound } from '../errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { Event } from '../models/Event.js'
import { Seat } from '../models/Seat.js'
import { createEvent } from '../services/eventService.js'

export const eventRoutes = Router()

// --- Checking a new event ---

// One of the frontend's own photos, or an uploaded JPEG as text. No other address.
const JPEG_START = 'data:image/jpeg;base64,'
function isPhoto(photo) {
  if (/^\/posters\/[a-z]+\.webp$/.test(photo)) return true
  if (!photo.startsWith(JPEG_START)) return false
  const base64 = photo.slice(JPEG_START.length)
  const bytes = Buffer.from(base64, 'base64')
  // Anyone can write "image/jpeg", so also look for the bytes every JPEG starts with
  return /^[A-Za-z0-9+/]+={0,2}$/.test(base64) && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

const words = z.string().trim().min(1)
const whole = (min, max) => z.number().int().min(min).max(max)

const layoutBody = z.object({
  rows: whole(1, 26), // named A to Z
  seatsPerRow: whole(1, 30),
  categories: z.array(z.object({
    name: words,
    price: whole(1, 1_000_000),
    rows: z.array(z.string().regex(/^[A-Z]$/)).min(1),
  })).min(1),
}).refine(({ rows, categories }) => {
  // Every row belongs to exactly one category
  const all = categories.flatMap((category) => category.rows)
  return all.length === rows && new Set(all).size === rows
})

const eventBody = z.object({
  title: words,
  venue: words,
  startsAt: z.coerce.date().refine((date) => date > new Date()),
  type: words.max(30),
  photo: z.string().max(1_000_000).refine(isPhoto).nullable().default(null),
  layout: layoutBody,
})

// What to say when a field is wrong
const BASICS = 'Give a title, a venue and a future date.'
const MESSAGES = {
  title: BASICS, venue: BASICS, startsAt: BASICS,
  type: 'Give a type of up to 30 characters.',
  photo: 'This photo cannot be used. Try another one.',
  layout: 'Check the rows, seats and prices.',
}

// --- Routes ---

// An id that is not even shaped like one is simply not found
const checkId = (id) => {
  if (!mongoose.isObjectIdOrHexString(id)) throw notFound('Event')
}

eventRoutes.get('/', async (req, res) => {
  res.json(await Event.find().sort({ startsAt: 1 }))
})

eventRoutes.get('/:id', async (req, res) => {
  checkId(req.params.id)
  const event = await Event.findById(req.params.id)
  if (!event) throw notFound('Event')
  res.json(event)
})

eventRoutes.post('/', requireAuth, requireRole('organiser', 'admin'), async (req, res) => {
  const { success, data, error } = eventBody.safeParse(req.body)
  if (!success) throw invalid(MESSAGES[error.issues[0].path[0]] ?? 'Check the event details.')
  res.status(201).json(await createEvent({ ...data, organiserId: req.user.id }))
})

// Group C adds the waiting room check here (NOT_ADMITTED).
eventRoutes.get('/:id/seats', requireAuth, requireRole('customer'), async (req, res) => {
  checkId(req.params.id)
  if (!await Event.exists({ _id: req.params.id })) throw notFound('Event')
  // Ids grow in the order the seats were made, so this gives A1, A2, ... A10
  const seats = await Seat.find({ eventId: req.params.id }).sort({ _id: 1 })
  res.json(seats.map((seat) => seatView(seat, req.user.id)))
})

// What one user may see of a seat. holdBy is never sent.
function seatView({ id, seatNo, category, price, status, holdBy, holdExpiresAt }, userId) {
  const mine = status === 'held' && String(holdBy) === userId && holdExpiresAt > new Date()
  return { id, seatNo, category, price, status, mine, ...(mine && { holdExpiresAt }) }
}
