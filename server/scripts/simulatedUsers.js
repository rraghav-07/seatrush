// The simulated people of npm run demo. They exist only in Redis: no account, no
// password, no token. Their ids can never be MongoDB ids, so they cannot hold or book.
import { reason, StartupError } from '../src/errors.js'
import { quick, redis } from '../src/redis.js'
import { joinsKey } from '../src/services/waitingRoom.js'

const IDS = Array.from({ length: 12 }, (_, i) => `simulated-user-${String(i + 1).padStart(2, '0')}`)

// Who goes ahead of a joining user: the simulated users for the first join of an event,
// and nobody after that. The counter exists as soon as anyone has joined, and is never reset.
export async function simulatedUsersAhead(eventId) {
  return await quick(redis.exists(joinsKey(eventId))) ? [] : IDS
}

// Forgets the last demo. Deletes only keys that start with "demo:".
// One at a time, because on a sharded database they can be in different slots.
export async function clearDemoKeys(client, prefix) {
  if (prefix !== 'demo:') throw new StartupError('Refusing to delete: the prefix is not "demo:".')
  try {
    for await (const found of client.scanIterator({ MATCH: 'demo:*' })) {
      for (const key of [found].flat()) if (key.startsWith('demo:')) await quick(client.del(key))
    }
  } catch (err) {
    // The original text could contain a server address, so only its short cause goes on
    throw new StartupError(`The old demo keys could not be cleared (${reason(err)}).`)
  }
}
