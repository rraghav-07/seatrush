// Limits for login and sign-up, counted in Redis. A try takes a place BEFORE the password is
// checked, so many parallel tries cannot all slip through. A correct password gives it back.
import { createHmac } from 'node:crypto'
import { config } from '../config.js'
import { ApiError, reason } from '../errors.js'
import { keyOf, quick, redis } from '../redis.js'

// --- Counters ---
// Counters that belong together: { seconds, keys, limits }, with one limit for each key.

// Keys never show an email or address. A plain hash would not be enough: anyone could hash
// a guessed email and compare. This hash also needs our secret.
const hide = (text) => createHmac('sha256', config.jwtSecret).update(`limit:${text}`).digest('hex')

// The {braces} keep both keys in one slot, as in waitingRoom.js. Without an email only the address counts.
export function loginCounters(address, email) {
  const perAddress = keyOf(`login:{${hide(address)}}`)
  return {
    seconds: 15 * 60,
    keys: email === null ? [perAddress] : [perAddress, `${perAddress}:${hide(email)}`],
    limits: email === null ? [100] : [100, 5],
  }
}
export const signupCounters = (address) => ({ seconds: 60 * 60, keys: [keyOf(`signup:{${hide(address)}}`)], limits: [100] })

// --- Scripts ---
// Redis runs a script as one step. With two separate commands, a crash after "add 1" and before
// "set the expiry" would leave a counter that never ends, and that visitor would stay blocked.

const TAKE = `
  -- KEYS: the counters.  ARGV: seconds, then one limit per counter.
  -- Returns 0 if there was a place, or the seconds to wait. A refused try adds nothing.
  local function expire(key)   -- only if it has no expiry yet, so a try never makes the wait longer
    if redis.call('TTL', key) == -1 then redis.call('EXPIRE', key, ARGV[1]) end
  end
  local wait = 0
  for i, key in ipairs(KEYS) do
    if tonumber(redis.call('GET', key) or '0') >= tonumber(ARGV[i + 1]) then
      expire(key)
      wait = math.max(wait, redis.call('TTL', key), 1)   -- at least 1: TTL rounds, and 0 means "go on"
    end
  end
  if wait > 0 then return wait end
  for _, key in ipairs(KEYS) do
    redis.call('INCR', key)
    expire(key)
  end
  return 0
`
const GIVE_BACK = `
  -- A counter can expire in the meantime. DECR would then make a new one, at -1 and without an end.
  for _, key in ipairs(KEYS) do
    if tonumber(redis.call('GET', key) or '0') > 0 then redis.call('DECR', key) end
  end
  return 0
`

// Returns 0, or the seconds to wait. quick() gives up after 2 seconds. Without Redis there is no
// limit, so we refuse. If only the reply was lost, the place stays taken until the counter expires.
export async function takePlace({ seconds, keys, limits }) {
  try {
    return await quick(redis.eval(TAKE, { keys, arguments: [seconds, ...limits].map(String) }))
  } catch (err) {
    console.error(`Login limits: no answer from Redis (${reason(err)})`)
    throw new ApiError(503, 'UNAVAILABLE', 'Login and sign-up are not available right now. Please try again in a minute.')
  }
}

// Never throws: a correct login must work even if this fails. Then the place stays taken until it expires.
export async function giveBack({ keys }) {
  try {
    await quick(redis.eval(GIVE_BACK, { keys, arguments: [] }))
  } catch (err) {
    console.error(`Login limits: a place was not given back (${reason(err)})`)
  }
}
