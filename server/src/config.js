// All settings in one place. This is the only file that loads .env. A load test never loads it.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { StartupError } from './errors.js'

const pathOf = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url))
const REQUIRED = ['MONGODB_URI', 'REDIS_HOST', 'REDIS_PORT', 'REDIS_USERNAME', 'REDIS_PASSWORD', 'REDIS_TLS', 'JWT_SECRET']

// Stops before anything connects. Errors name the setting, never its value.
export function checkSettings(settings, isTest) {
  const missing = REQUIRED.filter((name) => !settings[name]?.trim())
  if (missing.length > 0) throw new StartupError(`Missing settings: ${missing.join(', ')}. Add them to server/.env.`)
  if (!['true', 'false'].includes(settings.REDIS_TLS.trim())) throw new StartupError('REDIS_TLS must be the text true or false.')
  if (!isTest) return
  if (settings.TEST_DB_NAME !== 'seatrush_test') throw new StartupError('Tests need TEST_DB_NAME=seatrush_test in test/test.env.')
  if (settings.REDIS_PREFIX !== 'test:') throw new StartupError('Tests need REDIS_PREFIX=test: in test/test.env.')
}

// The only addresses a load test accepts: this laptop.
const LOAD_ONLY = {
  MONGODB_URI: 'mongodb://127.0.0.1:27018/?replicaSet=rs-load',
  REDIS_HOST: '127.0.0.1', REDIS_PORT: '6380', REDIS_TLS: 'false', PORT: '4100',
}
export function checkLoadSettings(settings, nodeEnv) {
  if (nodeEnv === 'production') throw new StartupError('The load test never runs in production.')
  for (const [name, value] of Object.entries(LOAD_ONLY)) {
    if (settings[name] !== value) throw new StartupError(`A load test needs ${name}=${value} in loadtest/load.env.`)
  }
}

// test/helpers.js turns test mode on before this file is loaded
const isTest = process.env.NODE_ENV === 'test'
// Only scripts/demo.js sets this. It is read before .env loads, so .env cannot turn it on.
const isDemo = process.env.DEMO_QUEUE === 'true'
// Only the two scripts in loadtest/ set this
const isLoad = process.env.LOAD_TEST === 'true'
if (isLoad && (isTest || isDemo)) throw new StartupError('A load test cannot be combined with the tests or the demo.')
// Only test/localOnly.js sets this, for npm run test:race: the tests, on the local databases
const isLocalTest = process.env.LOCAL_TEST === 'true'
if (isLocalTest && (!isTest || isDemo)) throw new StartupError('LOCAL_TEST is only for the tests.')
if (!isLoad && !isLocalTest) dotenv.config({ path: pathOf('.env'), quiet: true })
// After .env, because NODE_ENV could be set there
if (isDemo && process.env.NODE_ENV === 'production') throw new StartupError('The demo never runs in production.')

const readEnv = (file) => dotenv.parse(readFileSync(pathOf(file)))
// A load test takes every setting from load.env, and none from the terminal.
// A local test does the same, and test.env then wins: its own database, prefix and short holds.
const settings = isLoad || isLocalTest ? { ...readEnv('loadtest/load.env'), ...(isTest && readEnv('test/test.env')) } : {
  ...process.env,
  // In test mode these two may only come from test/test.env, so forget any others
  TEST_DB_NAME: undefined,
  REDIS_PREFIX: undefined,
  ...(isTest && readEnv('test/test.env')),
}
if (isLoad || isLocalTest) checkLoadSettings(settings, process.env.NODE_ENV) // local addresses only
checkSettings(settings, isTest)

// An empty setting counts as missing, so a copied .env.example works
const get = (name, fallback) => settings[name]?.trim() || fallback
const getNumber = (name, fallback) => {
  const value = Number(get(name, fallback))
  if (!(value > 0)) throw new StartupError(`${name} must be a number above 0.`)
  return value
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  mongoUri: get('MONGODB_URI'),
  dbName: isTest ? settings.TEST_DB_NAME : isLoad ? 'seatrush_load' : 'seatrush',
  redis: {
    host: get('REDIS_HOST'),
    port: Number(get('REDIS_PORT')),
    username: get('REDIS_USERNAME'),
    password: get('REDIS_PASSWORD'),
    // Only the exact text "true" enables TLS. The text "false" disables it.
    tls: get('REDIS_TLS') === 'true',
  },
  // Tests: "test:". Demo: exactly "demo:". Load test: "load:". Normal server: no prefix.
  redisPrefix: isTest ? settings.REDIS_PREFIX : isDemo ? 'demo:' : isLoad ? 'load:' : '',
  demo: isDemo, // /health then says demo: true
  loadTest: isLoad, // /health then says loadTest: true
  jwtSecret: get('JWT_SECRET'),
  jwtExpiresIn: get('JWT_EXPIRES_IN', '1h'),
  port: Number(get('PORT', 4000)),
  clientOrigin: get('CLIENT_ORIGIN', 'http://localhost:5173'),
  holdSeconds: getNumber('HOLD_SECONDS', 300),
  sweepIntervalMs: getNumber('SWEEP_INTERVAL_MS', 1000),
  admitIntervalMs: getNumber('ADMIT_INTERVAL_MS', 1000),
  admitBatch: getNumber('ADMIT_BATCH', 20), // users let in per turn, for each event
  admitTtlSeconds: getNumber('ADMIT_TTL_SECONDS', 600), // how long an admission lasts
  naiveRoutes: get('NAIVE_ROUTES') === 'true', // off unless it is exactly "true"
  behindRender: get('RENDER') === 'true', // Render sets this on its servers. Never set it yourself
}
