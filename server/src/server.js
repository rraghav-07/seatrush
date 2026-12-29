// Starts everything that serves clients, in a safe order. Used by index.js and the tests.
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { watchSeats } from './realtime/changeStream.js'
import { createSockets } from './realtime/socket.js'

export async function startServer(port, options) {
  const server = createServer(createApp(options))
  const io = createSockets(server)
  const stopWatching = await watchSeats(io) // 1. the change stream is open
  try {
    await new Promise((resolve, reject) => { // 2. only now can clients connect
      server.once('error', reject)
      server.listen(port, resolve)
    })
  } catch (err) {
    await stopWatching() // e.g. the port is in use: leave nothing running
    throw err
  }

  async function stop() {
    const closed = new Promise((resolve) => io.close(() => resolve())) // also closes the HTTP server
    server.closeAllConnections()
    await closed
    await stopWatching()
  }
  return { io, port: server.address().port, stop }
}
