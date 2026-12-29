// Creates an event together with its seats.
import mongoose from 'mongoose'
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
