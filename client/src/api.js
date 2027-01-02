// The only file that talks to a server. Pages import their data functions from here.
// false = the real server in server/. true = the mock in this browser, which needs no server.
import { io } from 'socket.io-client'
import { mockRival, mockSend, mockSocket } from './mock.js'

export const USE_MOCK = false
const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

// --- Login token ---
// sessionStorage is separate for each window, so two windows can be two users.
const TOKEN_KEY = 'seatrush-token'
export const getToken = () => sessionStorage.getItem(TOKEN_KEY)
export const saveToken = (token) => sessionStorage.setItem(TOKEN_KEY, token)
export const clearToken = () => sessionStorage.removeItem(TOKEN_KEY)

// AuthProvider registers a function here, to log the user out on any 401.
let handle401 = () => {}
export const onUnauthenticated = (fn) => { handle401 = fn }

// --- Requests ---
// Pages check err.code (e.g. 'SEAT_UNAVAILABLE') to decide what to show.
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

// How many requests have been waiting for more than 3 seconds. WakingNotice.jsx shows
// its message while there is at least one. Our free server needs about a minute to wake up.
const SLOW_MS = 3000
const GIVE_UP_MS = 90_000
let slowCount = 0
const slowListeners = new Set()
export const isSlow = () => slowCount > 0
export function onSlowChange(fn) {
  slowListeners.add(fn)
  return () => slowListeners.delete(fn)
}
function changeSlow(by) {
  slowCount += by
  slowListeners.forEach((fn) => fn())
}

// Real server: send JSON with the JWT, return { status, data }. signal can stop it at any moment.
async function realSend(method, path, body, token, signal) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(BASE_URL + path, { method, headers, signal, body: body && JSON.stringify(body) })
  // This throws if the connection is lost or the time is up while the answer is still coming in
  const text = await res.text()
  if (text === '') return { status: res.status, data: null } // a reply may have no body
  try {
    return { status: res.status, data: JSON.parse(text) }
  } catch (err) {
    if (res.ok) throw err // a "success" that is not from our server, such as another web page
    return { status: res.status, data: null }
  }
}

// Every endpoint below goes through here, so errors are handled in one place.
// It never repeats a request. After a timeout, a POST may still have worked on the server.
async function request(method, path, body) {
  const send = USE_MOCK ? mockSend : realSend
  const giveUp = new AbortController()
  const giveUpTimer = setTimeout(() => giveUp.abort(), GIVE_UP_MS)
  let wasSlow = false
  const slowTimer = setTimeout(() => { wasSlow = true; changeSlow(1) }, SLOW_MS)
  let reply
  try {
    reply = await send(method, path, body, getToken(), giveUp.signal)
  } catch {
    // No full reply: server down, no connection, or too slow. NETWORK is our own code.
    // Pay.jsx keeps its idempotency key only for this code, so paying again is safe.
    const problem = !giveUp.signal.aborted ? 'Cannot reach the server. Please try again.'
      : method === 'GET' ? 'The server did not answer. Please try again.'
        : "The server did not answer, so we can't tell if this worked. Check before you try again."
    throw new ApiError(0, 'NETWORK', problem)
  } finally { // always, also after an error
    clearTimeout(giveUpTimer)
    clearTimeout(slowTimer)
    if (wasSlow) changeSlow(-1)
  }
  if (reply.status >= 400) {
    // A wrong password is also a 401, but then nobody is logged in yet
    if (reply.status === 401 && path !== '/auth/login') handle401()
    const { code = 'UNKNOWN', message = 'Something went wrong.' } = reply.data?.error ?? {}
    throw new ApiError(reply.status, code, message)
  }
  return reply.data
}

// --- Endpoints (section 16, plus docs/api-changes.md) ---
export const getHealth = () => request('GET', '/health')

export const register = (name, email, password) =>
  request('POST', '/auth/register', { name, email, password })
export const login = (email, password) => request('POST', '/auth/login', { email, password })

export const getEvents = () => request('GET', '/events')
export const getEvent = (id) => request('GET', `/events/${id}`)
export const createEvent = (event) => request('POST', '/events', event)

export const joinQueue = (eventId) => request('POST', `/events/${eventId}/queue`)
export const getQueue = (eventId) => request('GET', `/events/${eventId}/queue`)

export const getSeats = (eventId) => request('GET', `/events/${eventId}/seats`)
export const holdSeat = (seatId) => request('POST', `/seats/${seatId}/hold`)
export const releaseSeat = (seatId) => request('POST', `/seats/${seatId}/release`)

// Demo only: someone else takes this seat, and nobody is told. Does nothing on the real server.
export const simulateRival = async (seatId) => USE_MOCK && mockRival(seatId)

export const createBooking = (seatId, idempotencyKey, payOk) =>
  request('POST', '/bookings', { seatId, idempotencyKey, payOk })
export const getMyBookings = () => request('GET', '/bookings/me')

export const getMyEvents = () => request('GET', '/organiser/events')
export const getAnalytics = (eventId) => request('GET', `/organiser/events/${eventId}/analytics`)

export const getAuditLog = () => request('GET', '/admin/audit')
export const getUsers = () => request('GET', '/admin/users')

// --- Live updates ---
// Both versions offer the same on(), emit() and disconnect().
export function connectSocket() {
  const token = getToken()
  if (USE_MOCK) return mockSocket(token)
  const socket = io(BASE_URL, { auth: { token } })
  // The server refused our login token: log out, like on any 401
  socket.on('connect_error', (err) => {
    if (err.data?.code !== 'UNAUTHENTICATED') return
    socket.disconnect()
    handle401()
  })
  return socket
}

// Joins the live room of an event. Like request(), it throws an ApiError if that fails.
const JOIN_ERRORS = { NOT_ADMITTED: 'Join the queue first.', NOT_FOUND: 'Event not found.' }
export async function joinEvent(socket, eventId) {
  let timer
  const answer = await new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, code: 'NO_ANSWER' }), 5000)
    socket.emit('event:join', { eventId }, resolve)
  })
  clearTimeout(timer)
  if (!answer.ok) throw new ApiError(0, answer.code, JOIN_ERRORS[answer.code] ?? 'Cannot connect to the live seat map. Please try again.')
}
