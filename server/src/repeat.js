// Runs a background job again and again. Returns the timer, for clearInterval.
import { reason } from './errors.js'

export function repeat(name, ms, job) {
  let running = false
  return setInterval(async () => {
    if (running) return // the last run is still going, so skip this turn
    running = true
    try {
      await job()
    } catch (err) {
      // One failed run must not stop the server. The next turn tries again.
      console.error(`${name} failed: ${reason(err)}`)
    } finally {
      running = false
    }
  }, ms)
}
