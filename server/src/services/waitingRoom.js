// The waiting room: joining the queue, and letting users in a few at a time.
import { config } from '../config.js'
import { keyOf, quick, redis } from '../redis.js'
import { repeat } from '../repeat.js'

// --- Keys ---
// The {braces} are a Redis hash tag: all keys of one event live in the same slot,
// so a script or MULTI may use them together, also on a sharded database.
export const queueKey = (eventId) => keyOf(`queue:{${eventId}}`)
export const joinsKey = (eventId) => keyOf(`joins:{${eventId}}`) // the last join number given out
export const admittedKey = (eventId, userId) => keyOf(`admitted:{${eventId}}:${userId}`)
const QUEUES = keyOf('queues') // in another slot, so always used on its own

// --- Joining ---

// Adds users in the given order and returns the last one's position.
// Redis runs a script as one step, so no other command can come in between.
const JOIN = `
  -- KEYS: 1 queue, 2 counter, then one admission key per user.  ARGV: the users, in the same order
  local position = 0
  for i, user in ipairs(ARGV) do
    if redis.call('EXISTS', KEYS[i + 2]) == 1 then
      redis.call('ZREM', KEYS[1], user)      -- already admitted: needs no place
      position = 0
    else
      if not redis.call('ZSCORE', KEYS[1], user) then
        -- New here: take the next number. Anyone already waiting keeps theirs.
        redis.call('ZADD', KEYS[1], redis.call('INCR', KEYS[2]), user)
      end
      position = redis.call('ZRANK', KEYS[1], user) + 1   -- 1 means next
    end
  end
  return position
`

let usersAhead = async () => [] // only npm run demo changes this
export const setUsersAhead = (fn) => { usersAhead = fn }

// "First" means the order in which Redis receives the joins.
// After a lost reply it is safe to join again: a place that was saved is kept.
export async function joinQueue(eventId, userId) {
  const users = [...await usersAhead(eventId), userId]
  await quick(redis.sAdd(QUEUES, eventId)) // first, so no queue is ever unknown to the worker
  return quick(redis.eval(JOIN, {
    keys: [queueKey(eventId), joinsKey(eventId), ...users.map((id) => admittedKey(eventId, id))],
    arguments: users,
  }))
}

export const isAdmitted = async (eventId, userId) =>
  await quick(redis.exists(admittedKey(eventId, userId))) === 1

// Position 0 means not waiting: already admitted, or never joined.
export async function getPlace(eventId, userId) {
  const [admitted, rank] = await quick(redis.multi()
    .exists(admittedKey(eventId, userId))
    .zRank(queueKey(eventId), userId)
    .exec())
  return { position: rank == null ? 0 : rank + 1, admitted: admitted === 1 }
}

// --- Admission ---

// Lets these users in and removes their places: both, or neither.
export async function letIn(eventId, userIds) {
  const multi = redis.multi()
  for (const userId of userIds) {
    // NX: a retry leaves a valid admission alone, and does not make it longer
    multi.set(admittedKey(eventId, userId), '1', { expiration: { type: 'EX', value: config.admitTtlSeconds }, condition: 'NX' })
  }
  multi.zRem(queueKey(eventId), userIds)
  await quick(multi.exec())
}

// { eventId, userIds }: chosen, but Redis has not answered yet.
// The same users are tried again until it does. They are never dropped or replaced.
let unfinished = null

async function finish(tell) {
  const { eventId, userIds } = unfinished
  // Safe to repeat. NX makes a new admission only if the last one expired.
  // ZREM removes any place they got by joining again meanwhile.
  await letIn(eventId, userIds)
  unfinished = null
  for (const userId of userIds) tell(userId, 'queue:admitted', { eventId })
  const waiting = await quick(redis.zRange(queueKey(eventId), 0, -1))
  waiting.forEach((userId, i) => tell(userId, 'queue:position', { eventId, position: i + 1 }))
}

// One turn. tell(userId, event, payload) sends a message to one user.
export async function admit(tell) {
  if (!redis.isReady) return // Redis is down: nobody is let in
  if (unfinished) return finish(tell) // the retry is the whole turn, so nobody else gets in first
  for (const eventId of await quick(redis.sMembers(QUEUES))) {
    const userIds = await quick(redis.zRange(queueKey(eventId), 0, config.admitBatch - 1))
    if (userIds.length === 0) continue
    unfinished = { eventId, userIds }
    await finish(tell)
  }
}

export const startAdmission = (tell) => repeat('Admission', config.admitIntervalMs, () => admit(tell))
