// Socket.IO: who may connect, and which rooms they are in.
import { Server } from 'socket.io'
import { config } from '../config.js'
import { ApiError, reason } from '../errors.js'
import { readToken } from '../middleware/auth.js'
import { requireEvent } from '../services/eventService.js'
import { isAdmitted } from '../services/waitingRoom.js'

const MAX_TIMER = 2 ** 31 - 1 // the longest timer Node allows, about 24 days

export function createSockets(server) {
  const io = new Server(server, { cors: { origin: config.clientOrigin } })

  // Runs before a connection is accepted
  io.use((socket, next) => {
    try {
      socket.data.user = readToken(socket.handshake.auth?.token)
    } catch (err) {
      err.data = { code: err.code } // Socket.IO sends only the message and "data"
      return next(err)
    }
    next()
  })

  io.on('connection', (socket) => {
    const { id, exp } = socket.data.user
    socket.join(`user:${id}`) // first, before any await, so no message is missed

    // When the token expires, cut the connection. The browser reconnects, is refused and logs out.
    const timer = setTimeout(() => socket.conn.close(), Math.min(exp * 1000 - Date.now(), MAX_TIMER))
    socket.on('disconnect', () => clearTimeout(timer))

    socket.on('event:join', async (message, answer) => {
      const result = await joinEvent(socket, message?.eventId)
      if (typeof answer === 'function') answer(result)
    })
  })
  return io
}

// Returns { ok: true } or { ok: false, code }. Only admitted users get into an event's room.
async function joinEvent(socket, id) {
  try {
    const eventId = await requireEvent(id)
    if (!await isAdmitted(eventId, socket.data.user.id)) return { ok: false, code: 'NOT_ADMITTED' }
    if (socket.connected) await socket.join(`event:${eventId}`)
    return { ok: true }
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, code: err.code } // NOT_FOUND
    console.error(`Could not join the event room: ${reason(err)}`)
    return { ok: false, code: 'SERVER_ERROR' }
  }
}

// Makes every browser reconnect, join again and reload. It closes the network connection,
// because after a normal server disconnect the browsers would not come back.
export function dropConnections(io) {
  for (const socket of io.of('/').sockets.values()) socket.conn.close()
}
