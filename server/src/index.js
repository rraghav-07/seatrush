// Starts the server. Requests are accepted only after everything here has worked.
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { config } from './config.js'
import { connectMongo, createIndexes } from './db.js'
import { reason } from './errors.js'
import { connectRedis } from './redis.js'
import { startSweeper } from './services/sweeper.js'

function stop(message) {
  console.error(`SeatRush could not start. ${message}`)
  process.exit(1)
}

try {
  await connectMongo()
  console.log(`MongoDB connected (database ${config.dbName})`)
  await createIndexes()
  console.log('Indexes ready')
  await connectRedis()
  console.log('Redis connected')
} catch (err) {
  stop(err.message)
}

startSweeper()
if (config.naiveRoutes) console.warn('Warning: the unsafe naive routes are on')

const server = createServer(createApp())
server.once('error', (err) => stop(`Port ${config.port} cannot be used (${reason(err)}).`))
server.listen(config.port, () => console.log(`SeatRush API on http://localhost:${config.port}`))
