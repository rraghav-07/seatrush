// Watches the seats collection and sends every status change to the event's room.
// This is the only source of seat:update messages.
import { setTimeout as wait } from 'node:timers/promises'
import mongoose from 'mongoose'
import { reason, withTimeout } from '../errors.js'
import { dropConnections } from './socket.js'

// Only status changes, and only the fields we send. holdBy never leaves the database.
const PIPELINE = [
  { $match: { $or: [{ 'updateDescription.updatedFields.status': { $exists: true } }, { operationType: 'invalidate' }] } },
  { $project: { operationType: 1, 'updateDescription.updatedFields.status': 1, 'fullDocument.eventId': 1, 'fullDocument.seatNo': 1 } },
]
const TOKEN_NOT_VALID = [260, 280, 286] // MongoDB can no longer continue from our token

export const openStream = (token) => mongoose.connection.db.collection('seats')
  .watch(PIPELINE, { fullDocument: 'updateLookup', ...(token && { resumeAfter: token }) })

function tellRoom(io, { fullDocument, updateDescription }) {
  if (!fullDocument) return // the seat was deleted meanwhile
  const eventId = String(fullDocument.eventId)
  io.to(`event:${eventId}`).emit('seat:update', { eventId, seatNo: fullDocument.seatNo, status: updateDescription.updatedFields.status })
}

let running = false // only one loop in the whole server

// Resolves once MongoDB has opened the stream, and returns a function that stops it.
// Tests can pass their own open().
export async function watchSeats(io, open = openStream) {
  if (running) throw new Error('The change stream is already being watched')
  running = true
  let stream
  let token // the last change we sent, only in memory
  let missedSome = false
  let stopped = false
  let markOpen
  const opened = new Promise((resolve) => { markOpen = resolve })

  async function loop() {
    while (!stopped) {
      try {
        stream = open(token)
        while (!stopped) {
          const change = await stream.tryNext() // the first call opens the stream in MongoDB; null = no change yet
          if (change?.operationType === 'invalidate') throw Object.assign(new Error('The stream ended'), { code: 260 })
          markOpen() // MongoDB has answered, so the stream is open, with or without a change
          // The new stream is open, so what clients load from now on cannot go stale
          if (missedSome) { missedSome = false; dropConnections(io) }
          if (!change) continue
          tellRoom(io, change)
          token = change._id // only after sending
        }
      } catch (err) {
        if (stopped) break
        console.error(`Change stream lost, reconnecting: ${reason(err)}`)
        if (TOKEN_NOT_VALID.includes(err.code)) token = undefined
        if (!token) missedSome = true // we cannot continue, so clients must reload
        await stream?.close().catch(() => {})
        await wait(1000)
      }
    }
    running = false
  }

  const finished = loop()
  async function stop() {
    stopped = true
    await stream?.close().catch(() => {})
    await finished
  }
  try {
    await withTimeout(opened, 10_000)
  } catch (err) {
    await stop()
    throw err
  }
  return stop
}
