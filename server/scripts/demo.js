// npm run demo: the normal server, with simulated people ahead of you in the queue.
import { reason, StartupError } from '../src/errors.js' // loads no settings, so it may come first

if (process.env.NODE_ENV === 'production') {
  console.error('The demo never runs in production.')
  process.exit(1)
}
// Set before config.js is imported. That is why every import below is dynamic.
process.env.DEMO_QUEUE = 'true' // makes config.redisPrefix "demo:"
process.env.ADMIT_BATCH = '1'
process.env.ADMIT_INTERVAL_MS = '2000'

// Only our own text is printed in full. Other errors can contain a path or an address.
function explain(err) {
  if (err instanceof StartupError) return err.message
  const cause = reason(err)
  const isMissing = ['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'].includes(cause)
  return isMissing ? `${cause}. Run npm install in server.` : `${cause}.`
}

try {
  const { config } = await import('../src/config.js')
  if (config.redisPrefix !== 'demo:') throw new StartupError('The Redis prefix is not "demo:".') // before connecting

  const { connectRedis, redis } = await import('../src/redis.js') // creates the client, does not connect
  const { setUsersAhead } = await import('../src/services/waitingRoom.js')
  const { clearDemoKeys, simulatedUsersAhead } = await import('./simulatedUsers.js')
  await connectRedis()
  await clearDemoKeys(redis, config.redisPrefix) // checks the prefix once more
  setUsersAhead(simulatedUsersAhead)
  console.log('DEMO: the people ahead of you in the queue are simulated')
  await import('../src/index.js') // reports its own startup errors and exits
} catch (err) {
  console.error(`The demo could not start. ${explain(err)}`)
  process.exit(1)
}
