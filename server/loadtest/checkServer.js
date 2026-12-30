// Is this really the load test server, with both databases up? run.js asks before every run.
export async function checkServer(address) {
  const health = await fetch(`${address}/health`, { signal: AbortSignal.timeout(5000) })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null) // no answer
  if (health?.loadTest !== true) throw new Error('This is not the load test server. Start npm run load:server first.')
  if (health.mongo !== 'up' || health.redis !== 'up') throw new Error('A local database is down. Run npm run load:db first.')
}
