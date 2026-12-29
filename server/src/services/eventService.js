// Creates an event together with its seats, and checks that an event exists.
import mongoose from 'mongoose'
import { notFound } from '../errors.js'
import { Event } from '../models/Event.js'
import { Seat } from '../models/Seat.js'

// One seat per row and number: A1, A2, ... B1, B2, ...
function makeSeats(event) {
  const seats = []
  for (const { name, price, rows } of event.layout.categories) {
    for (const row of rows) {
      for (let n = 1; n <= event.layout.seatsPerRow; n++) {
        seats.push({ eventId: event._id, seatNo: `${row}${n}`, category: name, price })
      }
    }
  }
  return seats
}

// A transaction saves both or neither, so no event can exist with missing seats.
export async function createEvent(data) {
  let event
  await mongoose.connection.transaction(async (session) => {
    [event] = await Event.create([data], { session })
    await Seat.insertMany(makeSeats(event), { session })
  })
  return event
}

// Returns the event's id as text, or throws NOT_FOUND. The id comes from a client, so it can be anything.
export async function requireEvent(id) {
  const isId = typeof id === 'string' && mongoose.isObjectIdOrHexString(id)
  const event = isId && await Event.exists({ _id: id })
  if (!event) throw notFound('Event')
  return String(event._id)
}
