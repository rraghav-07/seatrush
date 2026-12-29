// The Redis connection. The waiting room keeps its queues here.
import { createClient } from 'redis'
import { config } from './config.js'
import { reason, StartupError, withTimeout } from './errors.js'

const { host, port, tls, username, password } = config.redis

function makeClient() {
  try {
    return createClient({
      username,
      password,
      socket: {
        host, port, tls,
        connectTimeout: 5000,
        // After a lost connection keep trying, at first quickly and then every 3 s
        reconnectStrategy: (tries) => Math.min(100 * 2 ** tries, 3000),
      },
      disableOfflineQueue: true, // while disconnected, fail at once instead of waiting
    })
  } catch (err) {
    // The original text could repeat a setting's value
    throw new StartupError(`The Redis client could not be created (${reason(err)}). Check the REDIS_ settings.`)
  }
}
export const redis = makeClient()

// Without an "error" listener, a lost connection would crash the server.
let lastError = null
redis.on('error', (err) => {
  // It fires on every try, so print each cause once
  if (reason(err) !== lastError) console.error(`Redis error: ${reason(err)}`)
  lastError = reason(err)
})
redis.on('ready', () => { lastError = null })

// connect() keeps trying forever, so at startup we give up after 10 seconds.
export async function connectRedis() {
  if (redis.isOpen) return // npm run demo has already connected
  try {
    await withTimeout(redis.connect(), 10_000)
  } catch (err) {
    throw new StartupError(`Cannot connect to Redis (${lastError ?? reason(err)}). Check the REDIS_ settings.`)
  }
  await checkHashTags()
}

// Every key name goes through here. Tests get the prefix "test:", the demo gets "demo:".
export const keyOf = (name) => config.redisPrefix + name

export const pingRedis = async () => redis.ping()

// --- Errors of a sharded Redis database ---

const SHARD_HELP = {
  MOVED: 'this Redis database uses the "OSS Cluster API", which SeatRush cannot use. Turn it off in the Redis Cloud console, under Performance.',
  CROSSSLOT: 'Redis does not keep the keys of one event together. The database must use the Redis hashing policy, which follows hash tags like {eventId}.',
}

// A MOVED message contains a server address. So this makes a new error with our own
// text, and the original is never printed or passed on. Other errors stay as they are.
// safeError() handles both cases: the error itself, and errors listed in replies by a
// failed MULTI. This was not tested on a sharded database.
function safeError(err) {
  const all = [err, ...(err?.replies ?? [])]
  const code = all.map((one) => one?.message?.match(/\b(MOVED|CROSSSLOT)\b/)?.[0]).find(Boolean)
  return code ? Object.assign(new Error(`${code}: ${SHARD_HELP[code]}`), { code }) : err
}

// Every waiting room command goes through here. A connection can be silent without
// being closed, so we wait 2 seconds at most. The command may still have run!
export async function quick(command) {
  try {
    return await withTimeout(command, 2000)
  } catch (err) {
    const safe = safeError(err)
    if (safe !== err) console.error(`Redis problem: ${safe.message}`)
    throw safe
  }
}

// Runs at startup. Can one script use two keys with the same hash tag? It only reads.
// Many tags, because on a sharded database one or two could work by luck.
export async function checkHashTags(client = redis) {
  const SCRIPT = "return redis.call('EXISTS', KEYS[1], KEYS[2])"
  const checks = Array.from({ length: 20 }, (_, i) => client.eval(SCRIPT, {
    keys: [keyOf(`check:{${i}}:a`), keyOf(`check:{${i}}:b`)], arguments: [],
  }))
  try {
    await withTimeout(Promise.all(checks), 5000)
  } catch (err) {
    const safe = safeError(err)
    // safe.message is our own text here, never the original one
    throw new StartupError(safe !== err ? safe.message : `Redis did not accept the startup check (${reason(err)}).`)
  }
}

// --- Recovery ---

// Calls fn once each time Redis is back after an outage, but not on the first start.
export function onRecovery(client, fn) {
  let started = Boolean(client.isReady)
  let lost = false
  client.on('reconnecting', () => { lost = started }) // fires on every try
  client.on('ready', () => {
    if (lost) fn()
    started = true
    lost = false
  })
}
