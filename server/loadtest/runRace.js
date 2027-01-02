// npm run load:race: many rounds of a payment just as the hold ends, with the safe and the
// broken version, on local databases only. Needs npm run load:db first, and no other terminal.
// Saves every run in a new file in docs/results/.
import { writeFileSync } from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'

process.env.LOAD_TEST = 'true' // before config.js is loaded, so the imports below are dynamic
const { connectMongo, createIndexes } = await import('../src/db.js')
const { makeToken } = await import('../src/middleware/auth.js')
const { AuditLog } = await import('../src/models/AuditLog.js')
const { Booking } = await import('../src/models/Booking.js')
const { Event } = await import('../src/models/Event.js')
const { Payment } = await import('../src/models/Payment.js')
const { Seat } = await import('../src/models/Seat.js')
const { User } = await import('../src/models/User.js')
const { connectRedis, redis } = await import('../src/redis.js')
const { CLOSE_MS, countAll, countLostPayments, describeRound, findMisses, has, playRounds, RIVAL_MS, startRaceServer } = await import('./race.js')

const ALL_ROUNDS = 1040 // 260 of each kind
// Every run in order. The versions take turns going first.
const PLAN = [
  { version: 'safe', repeat: 'warm-up' }, { version: 'broken', repeat: 'warm-up' },
  { version: 'safe', repeat: 1 }, { version: 'broken', repeat: 1 },
  { version: 'broken', repeat: 2 }, { version: 'safe', repeat: 2 },
  { version: 'safe', repeat: 3 }, { version: 'broken', repeat: 3 },
]

// The load test server has its own sweeper, which would disturb the counts
async function checkNoServer() {
  const isRunning = await fetch('http://127.0.0.1:4100/health', { signal: AbortSignal.timeout(2000) }).then(() => true, () => false)
  if (isRunning) throw new Error('Stop npm run load:server first. Its sweeper would disturb the counts.')
}

// Empties the local database and makes two new users
async function makeUsers() {
  if (mongoose.connection.db.databaseName !== 'seatrush_load') throw new Error('This is not the load test database.')
  for (const model of [AuditLog, Payment, Booking, Seat, Event, User]) await model.deleteMany({})
  for await (const found of redis.scanIterator({ MATCH: 'load:*', COUNT: 1000 })) {
    const keys = [found].flat()
    if (keys.length > 0) await redis.del(keys)
  }
  const [asha, ravi] = await Promise.all(['Asha', 'Ravi'].map(async (name) => {
    const user = await User.create({ name, email: `${name.toLowerCase()}@test.example`, passwordHash: 'not used', role: 'customer' })
    return { id: user.id, token: makeToken(user), name }
  }))
  return { asha, ravi }
}

async function play(address, { version, repeat }) {
  const game = { address, version, delays: { payment: [], hold: [] }, ...await makeUsers() }
  const rounds = await playRounds(game, ALL_ROUNDS)
  const counts = { ...countAll(rounds), lostPayments: await countLostPayments() }
  // "Valid" is only about the measurement. Bugs are results, and have their own columns.
  const notValid = findMisses(counts)
  if (rounds.length !== ALL_ROUNDS) notValid.push(`${rounds.length} rounds instead of ${ALL_ROUNDS}`)
  // The first problem rounds in full. The safe version should have none, so show more of them.
  const examples = rounds.filter((round) => round.problems.length > 0).slice(0, version === 'safe' ? 20 : 2).map(describeRound)
  const bothByAsha = rounds.filter((round) => has(round, 'two-bookings')
    && round.payments.filter((reply) => reply.status === 201).every((reply) => reply.user === game.asha)).length
  return { version, repeat, ...counts, bothByAsha, notValid, examples }
}

// --- The report ---

async function getSpecs() {
  const cpus = os.cpus()
  const mongo = await mongoose.connection.db.admin().serverInfo()
  const redisVersion = (await redis.info('server')).match(/redis_version:(\S+)/)?.[1]
  return [
    `- **Laptop:** ${cpus[0].model.trim()}, ${cpus.length} logical processors, ${Math.round(os.totalmem() / 2 ** 30)} GB memory`,
    `- **System:** ${os.version()} (${os.release()})`,
    `- **Versions:** Node ${process.version}, MongoDB ${mongo.version}, Redis ${redisVersion}. Both databases ran in Docker.`,
  ]
}

const show = (number) => number ?? '-' // a run that broke halfway has no numbers
const validText = ({ notValid }) => (notValid.length > 0 ? `**NOT VALID:** ${notValid.join('; ').replace(/[|\r\n]+/g, ' ')}` : 'yes')
const row = (...cells) => `| ${cells.join(' | ')} |`
const resultRow = (run) => row(run.version, run.repeat, show(run.rounds), `**${show(run.twoBookings)}**`, show(run.bothByAsha),
  `**${show(run.takenFromRavi)}**`, show(run.wrongRefusals), show(run.other), show(run.lostPayments), validText(run))
const raceRow = (run) => row(run.version, run.repeat, `${show(run.medianDelay)} ms`, `${show(run.slowestDelay)} ms`, show(run.justBefore), show(run.justAfter),
  show(run.close), show(run.ashaWonClose), show(run.endWonClose),
  show(run.endWon), show(run.sweeperFreed), show(run.raviTook), show(run.paymentFreed), show(run.nobodyFreed))

// Adds up the measured runs of one version, without the warm-up
function totalOf(runs, version) {
  const measured = runs.filter((run) => run.version === version && run.repeat !== 'warm-up' && !run.broke)
  const sum = (name) => measured.reduce((total, run) => total + run[name], 0)
  return `| ${version} | ${measured.length} | ${sum('rounds')} | **${sum('twoBookings')}** | **${sum('takenFromRavi')}** | ${sum('wrongRefusals')} | ${sum('other')} |`
}

const makeReport = (runs, specs, started) => `# A payment just as the hold ends

Written by \`npm run load:race\`, started on ${started}. These are the first ${runs.length} of ${PLAN.length} planned runs, in the order they ran. Failed runs are never left out or repeated.

In every round Asha holds a seat and pays. Her clicks are timed so that the server checks the seat from about 20 ms before to 20 ms after the end of her hold. At the same time the sweeper frees expired holds, or Ravi tries to hold the seat and pays at once, or both. In a quarter of the rounds Asha also clicks twice.

- **safe:** the real code. It checks the hold and books the seat in one step.
- **broken:** wrong on purpose. It checks the hold first and books in a second step. It has no added pause.

## Totals of the measured runs

| Version | Runs | Rounds | (a) Seats with two bookings | (b) Seats taken from Ravi | Wrong refusals | Other problems |
|---|---|---|---|---|---|---|
${totalOf(runs, 'safe')}
${totalOf(runs, 'broken')}

## All runs

| Version | Run | Rounds | (a) Two bookings | Of these, both Asha's | (b) Taken from Ravi | Wrong refusals | Other problems | Payments without booking | Valid |
|---|---|---|---|---|---|---|---|---|---|
${runs.map(resultRow).join('\n')}

- **(a) Two bookings:** the seat was sold twice. Both can be Asha's if she clicked twice.
- **(b) Taken from Ravi:** Ravi was told that he has the seat, but only Asha has a booking. A seat can count in both (a) and (b).
- **Wrong refusals:** rounds in which a user was told that the payment came too late, although the seat is booked for them.
- **Other problems:** rounds in which seat, booking, payment, log and answers do not fit together in any other way. Seats in (a) or (b) are not counted again.
- **Valid** is only about the measurement: all rounds were played, at least 130 of 1,040 were close, Asha and the end of the hold each won at least 22 of those, and the sweeper and Ravi each ended some holds. Problems are results and do not make a run invalid.

## Was the race really hit?

| Version | Run | Click to seat check, median | Slowest | Checks just before the end | Checks just after | Close rounds | Close: Asha won | Close: end of hold won | All: end of hold won | Ended by sweeper | Ended by Ravi | Ended by refused payment | Ended by nobody |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
${runs.map(raceRow).join('\n')}

- **Just before and just after** mean at most ${CLOSE_MS} ms from the end of the hold.
- **Close rounds:** the server checked Asha's seat at most ${CLOSE_MS} ms from the end of the hold, and the sweeper or Ravi tried to take the same seat at most ${RIVAL_MS} ms from that check.
- **Ended by** shows who ended the old hold in all rounds that the end of the hold won. The four numbers add up to "All: end of hold won". A refused payment frees the seat only in the safe version.

## Examples of problem rounds

At most 20 for each run of the safe version and 2 for the broken one. Times are in ms from the end of the hold.

${runs.filter((run) => run.examples?.length > 0).map((run) => `**${run.version}, ${run.repeat}**\n\n\`\`\`\n${run.examples.join('\n')}\n\`\`\``).join('\n\n') || 'None.'}

## Where it ran

${specs.join('\n')}

## Limits

- The test, the server and both databases shared one laptop.
- The rounds aim at the worst moment on purpose. This does not show how often it happens on a real site.
- Four rounds ran at the same moment. Each version measured its own delay from click to seat check, and clicked earlier by that time.
- There was one server and one MongoDB member.
`

// --- All runs ---

let server
try {
  await checkNoServer()
  await connectMongo()
  await connectRedis()
  await createIndexes()
  const specs = await getSpecs()
  server = await startRaceServer() // no pause between the steps of the broken version

  const started = new Date().toLocaleString('sv-SE') // e.g. 2026-12-31 14:05:09
  const file = `race-${started.replace(' ', '-').replaceAll(':', '')}.md`
  const runs = []
  for (const next of PLAN) {
    console.log(`Running: ${next.version}, ${next.repeat}...`)
    // A run that breaks is kept too, with its reason
    const run = await play(server.address, next).catch((err) => ({ ...next, broke: true, notValid: [err.message] }))
    runs.push(run)
    // Saved after every run. wx: the first time, never overwrite an older report.
    writeFileSync(fileURLToPath(new URL(`../../docs/results/${file}`, import.meta.url)), makeReport(runs, specs, started), { flag: runs.length === 1 ? 'wx' : 'w' })
    console.log(`  ${show(run.close)} close rounds of ${show(run.rounds)}, two bookings: ${show(run.twoBookings)}, taken from Ravi: ${show(run.takenFromRavi)}, ` +
      `wrong refusals: ${show(run.wrongRefusals)}, other problems: ${show(run.other)}, valid: ${validText(run)}`)
    if (run.broke) break // a database is probably gone
  }

  console.log(`\n${runs.length} of ${PLAN.length} runs saved in docs/results/${file}`)
  if (runs.some((run) => run.notValid.length > 0)) {
    console.error('NOT VALID: at least one run failed. The reason is in the last column.')
    process.exitCode = 1
  }
} catch (err) {
  console.error(`The race test stopped. ${err.message}`)
  process.exitCode = 1
} finally {
  server?.stop()
  if (redis.isOpen) redis.destroy()
  await mongoose.disconnect()
}
