// The Redis connection. The waiting room (group C) keeps its queues here.
import { createClient } from 'redis'
import { config } from './config.js'
import { reason, withTimeout } from './errors.js'

const { host, port, tls, username, password } = config.redis

export const redis = createClient({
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
  try {
    await withTimeout(redis.connect(), 10_000)
  } catch (err) {
    throw new Error(`Cannot connect to Redis (${lastError ?? reason(err)}). Check the REDIS_ settings.`)
  }
}

// Every key name goes through here. Tests get the prefix "test:".
export const keyOf = (name) => config.redisPrefix + name

export const pingRedis = async () => redis.ping()
