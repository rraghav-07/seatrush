// A fake server that runs in the browser, used until the real backend exists.
// localStorage plays the database and BroadcastChannel plays Socket.IO.
// Only api.js imports this file.
import { seed } from './mockData.js'

const DB_KEY = 'seatrush-mock-db-2' // delete this key in DevTools to reset the demo data
const CHANNEL = 'seatrush-mock-socket'
const DELAY_MS = 200 // pretend network delay, so loading states are visible

// Settings, named like the real server's environment variables
const ADMIT_INTERVAL_MS = 1000
const ADMIT_BATCH = 2 // users admitted each time
const ADMIT_TTL_SECONDS = 600 // how long an admission lasts
const SIMULATED_USERS = 12 // put ahead of the first person in an empty queue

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

// --- Background work ---

// Admission: lets the next users of every queue in, and tells the others their position.
function admit(db) {
  const now = Date.now()
  // Every open window runs this, so check that nobody else has just done it
  if (now - db.lastAdmission < ADMIT_INTERVAL_MS - 100) return
  for (const [eventId, queue] of Object.entries(db.queues)) {
    if (queue.length === 0) continue
    db.lastAdmission = now
    for (const { userId, simulated } of queue.splice(0, ADMIT_BATCH)) {
      if (simulated) continue
      db.admitted[`${eventId}:${userId}`] = now + ADMIT_TTL_SECONDS * 1000
      emit('queue:admitted', { eventId }, userId)
    }
    queue.forEach(({ userId, simulated }, i) => {
      if (!simulated) emit('queue:position', { eventId, position: i + 1 }, userId)
    })
  }
}

// Starts with the first request, so nothing runs when api.js uses the real server.
let worker
function startWorker() {
  worker ??= setInterval(() => withDb((db) => {
    admit(db)
  }), 1000)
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

// The mock token is "mock.<user id>.<expiry time>". It is not a real, signed JWT.
const TOKEN_MS = 60 * 60 * 1000 // 1 hour, like JWT_EXPIRES_IN
const makeToken = (user) => `mock.${user.id}.${Date.now() + TOKEN_MS}`
const userIdFrom = (token) => token?.split('.')[1]
const publicUser = ({ id, name, email, role, createdAt }) => ({ id, name, email, role, createdAt })

// Like requireAuth + requireRole on the real server: 401 or 403, or returns the user.
function requireRole({ db, token }, ...roles) {
  const user = db.users.find((u) => u.id === userIdFrom(token))
  const expired = Number(token?.split('.')[2]) < Date.now()
  if (!user || expired) throw new MockError(401, 'UNAUTHENTICATED', 'Please log in again.')
  if (!roles.includes(user.role)) throw new MockError(403, 'FORBIDDEN', 'Your account cannot do this.')
  return user
}

const findEvent = (db, id) => {
  const event = db.events.find((e) => e.id === id)
  if (!event) throw notFound('Event')
  return event
}

// 1 means next. 0 means not in the queue.
const positionOf = (queue, userId) => queue.findIndex((entry) => entry.userId === userId) + 1
const isAdmitted = (db, eventId, userId) => db.admitted[`${eventId}:${userId}`] > Date.now()

// 'METHOD /path' -> function that returns { status, data }.
const routes = {
  'GET /health': () => ok({ mongo: 'mock', redis: 'mock' }),

  // --- Accounts ---
  'POST /auth/register': ({ db, body }) => {
    const { name, email, password } = body
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) throw invalid('Check your name, email and password.')
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw invalid('An account with this email already exists.')
    const user = { id: crypto.randomUUID(), name, email, password, role: 'customer', createdAt: new Date().toISOString() }
    db.users.push(user)
    return ok({ user: publicUser(user), token: makeToken(user) }, 201)
  },
  'POST /auth/login': ({ db, body }) => {
    const user = db.users.find((u) => u.email.toLowerCase() === body.email.toLowerCase() && u.password === body.password)
    if (!user) throw new MockError(401, 'UNAUTHENTICATED', 'Wrong email or password.')
    return ok({ token: makeToken(user), user: publicUser(user) })
  },

  // --- Events ---
  'GET /events': ({ db }) => ok(db.events.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))),
  'GET /events/:id': ({ db, id }) => ok(findEvent(db, id)),

  // --- Waiting room ---
  'POST /events/:id/queue': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const event = findEvent(ctx.db, ctx.id)
    if (isAdmitted(ctx.db, event.id, user.id)) return ok({ position: 0 })
    const queue = (ctx.db.queues[event.id] ??= [])
    if (queue.length === 0) {
      for (let i = 1; i <= SIMULATED_USERS; i++) queue.push({ userId: `simulated${i}`, simulated: true })
    }
    // Joining twice keeps the first place, like Redis ZADD NX
    if (!positionOf(queue, user.id)) queue.push({ userId: user.id })
    return ok({ position: positionOf(queue, user.id) })
  },
  'GET /events/:id/queue': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const event = findEvent(ctx.db, ctx.id)
    return ok({ position: positionOf(ctx.db.queues[event.id] ?? [], user.id), admitted: isAdmitted(ctx.db, event.id, user.id) })
  },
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

// Same inputs and output as realSend in api.js.
export async function mockSend(method, path, body, token) {
  startWorker()
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
  if (!navigator.onLine) throw new Error('offline')
  try {
    const { handler, id } = findRoute(method, path)
    return await withDb((db) => handler({ db, id, body, token }))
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
