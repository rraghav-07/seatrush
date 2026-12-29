// Starts the server. Requests are accepted only after everything here has worked.
import { config } from './config.js'
import { connectMongo, createIndexes } from './db.js'
import { reason } from './errors.js'
import { dropConnections } from './realtime/socket.js'
import { connectRedis, onRecovery, redis } from './redis.js'
import { startServer } from './server.js'
import { startSweeper } from './services/sweeper.js'
import { startAdmission } from './services/waitingRoom.js'

function stop(message) {
  console.error(`SeatRush could not start. ${message}`)
  process.exit(1)
}

let io
try {
  await connectMongo()
  console.log(`MongoDB connected (database ${config.dbName})`)
  await createIndexes()
  console.log('Indexes ready')
  await connectRedis()
  // Registered at once, so an outage during startup is noticed too. Pages then join again and reload.
  onRecovery(redis, () => { if (io) dropConnections(io) })
  console.log('Redis connected')
} catch (err) {
  stop(err.message)
}

try {
  ({ io } = await startServer(config.port))
} catch (err) {
  stop(err.syscall === 'listen'
    ? `Port ${config.port} cannot be used (${reason(err)}).`
    : `The change stream did not open (${reason(err)}).`)
}
console.log('Change stream open')

startSweeper()
startAdmission((userId, event, payload) => io.to(`user:${userId}`).emit(event, payload))
if (config.naiveRoutes) console.warn('Warning: the unsafe naive routes are on')
console.log(`SeatRush API on http://localhost:${config.port}`)
