// A fake server that runs in the browser, used until the real backend exists.
// localStorage plays the database and BroadcastChannel plays Socket.IO.
// Only api.js imports this file.
import { seed } from './mockData.js'

const DB_KEY = 'seatrush-mock-db-2' // delete this key in DevTools to reset the demo data
const CHANNEL = 'seatrush-mock-socket'
const DELAY_MS = 200 // pretend network delay, so loading states are visible

// --- Socket messages from the "server" ---

const sender = new BroadcastChannel(CHANNEL)
let outbox = [] // messages waiting for the current database work to be saved

// Send an event to a room, or to one user if toUserId is given.
const emit = (event, payload, toUserId) => outbox.push({ event, payload, toUserId })

// --- Database access ---

// Runs work(db) while holding one lock shared by all windows, then saves.
// Holds, the expiry sweeper and queue admission all use this, so no two of
// them can read the same old data. It does the job of MongoDB's atomic update.
// If work() throws, nothing is saved or sent, like an aborted transaction.
function withDb(work) {
  return navigator.locks.request(DB_KEY, () => {
    const before = localStorage.getItem(DB_KEY)
    const db = JSON.parse(before) ?? seed()
    outbox = []
    const result = work(db)
    const after = JSON.stringify(db)
    if (after !== before) localStorage.setItem(DB_KEY, after)
    outbox.forEach((message) => sender.postMessage(message)) // tell the windows only after saving
    return result
  })
}

// --- Routes ---

// Throw this inside a route to send an error reply.
class MockError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const ok = (data, status = 200) => ({ status, data })
const notFound = (what) => new MockError(404, 'NOT_FOUND', `${what} not found.`)
const invalid = (message) => new MockError(400, 'VALIDATION', message)

const findEvent = (db, id) => {
  const event = db.events.find((e) => e.id === id)
  if (!event) throw notFound('Event')
  return event
}

// 'METHOD /path' -> function that returns { status, data }.
const routes = {
  'GET /health': () => ok({ mongo: 'mock', redis: 'mock' }),

  // --- Events ---
  'GET /events': ({ db }) => ok(db.events.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))),
  'GET /events/:id': ({ db, id }) => ok(findEvent(db, id)),
  // (more routes)
}

// Finds the route for a path and reads its :id, e.g. /events/e1 fits /events/:id.
function findRoute(method, path) {
  for (const [key, handler] of Object.entries(routes)) {
    const [routeMethod, pattern] = key.split(' ')
    const match = path.match(new RegExp(`^${pattern.replace(':id', '([^/]+)')}$`))
    if (routeMethod === method && match) return { handler, id: match[1] }
  }
  throw new MockError(404, 'NOT_FOUND', `The mock has no ${method} ${path}.`)
}

// Mock tokens look like "mock.customer1". They are not real JWTs.
const userIdFrom = (token) => token?.split('.')[1]

// Same inputs and output as realSend in api.js.
export async function mockSend(method, path, body, token) {
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
  if (!navigator.onLine) throw new Error('offline')
  try {
    const { handler, id } = findRoute(method, path)
    return await withDb((db) => handler({ db, id, body, userId: userIdFrom(token) }))
  } catch (err) {
    if (!(err instanceof MockError)) {
      console.error(err) // a bug in the mock, not an API error
      throw err
    }
    return { status: err.status, data: { error: { code: err.code, message: err.message } } }
  }
}

// --- Fake Socket.IO ---

// Client side: behaves like the object that io() returns.
export function mockSocket(token) {
  const userId = userIdFrom(token)
  const channel = new BroadcastChannel(CHANNEL)
  const joined = new Set() // event rooms this socket is in
  const handlers = {} // event name -> list of functions
  const fire = (event, payload) => handlers[event]?.forEach((fn) => fn(payload))

  channel.onmessage = ({ data }) => {
    if (!navigator.onLine) return // messages sent while offline are lost
    const forMe = data.toUserId ? data.toUserId === userId : joined.has(data.payload.eventId)
    if (forMe) fire(data.event, data.payload)
  }

  // Like a real server, forget the rooms on disconnect. The page must rejoin.
  const goOffline = () => { joined.clear(); fire('disconnect') }
  const goOnline = () => fire('connect')
  window.addEventListener('offline', goOffline)
  window.addEventListener('online', goOnline)
  const firstConnect = setTimeout(goOnline, 0) // after the page has added its handlers

  return {
    on(event, fn) { (handlers[event] ??= []).push(fn) },
    emit(event, payload) { if (event === 'event:join') joined.add(payload.eventId) },
    disconnect() {
      clearTimeout(firstConnect)
      channel.close()
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    },
  }
}
