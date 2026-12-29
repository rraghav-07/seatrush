// All settings in one place. This is the only file that loads .env.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const pathOf = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url))
const REQUIRED = ['MONGODB_URI', 'REDIS_HOST', 'REDIS_PORT', 'REDIS_USERNAME', 'REDIS_PASSWORD', 'REDIS_TLS', 'JWT_SECRET']

// Stops before anything connects. Errors name the setting, never its value.
export function checkSettings(settings, isTest) {
  const missing = REQUIRED.filter((name) => !settings[name]?.trim())
  if (missing.length > 0) throw new Error(`Missing settings: ${missing.join(', ')}. Add them to server/.env.`)
  if (!['true', 'false'].includes(settings.REDIS_TLS.trim())) throw new Error('REDIS_TLS must be the text true or false.')
  if (!isTest) return
  if (settings.TEST_DB_NAME !== 'seatrush_test') throw new Error('Tests need TEST_DB_NAME=seatrush_test in test/test.env.')
  if (settings.REDIS_PREFIX !== 'test:') throw new Error('Tests need REDIS_PREFIX=test: in test/test.env.')
}

// test/helpers.js turns test mode on before this file is loaded
const isTest = process.env.NODE_ENV === 'test'
dotenv.config({ path: pathOf('.env'), quiet: true })

const settings = {
  ...process.env,
  // In test mode these two may only come from test/test.env, so forget any others
  TEST_DB_NAME: undefined,
  REDIS_PREFIX: undefined,
  ...(isTest && dotenv.parse(readFileSync(pathOf('test/test.env')))),
}
checkSettings(settings, isTest)

// An empty setting counts as missing, so a copied .env.example works
const get = (name, fallback) => settings[name]?.trim() || fallback
const getNumber = (name, fallback) => {
  const value = Number(get(name, fallback))
  if (!(value > 0)) throw new Error(`${name} must be a number above 0.`)
  return value
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  mongoUri: get('MONGODB_URI'),
  dbName: isTest ? settings.TEST_DB_NAME : 'seatrush',
  redis: {
    host: get('REDIS_HOST'),
    port: Number(get('REDIS_PORT')),
    username: get('REDIS_USERNAME'),
    password: get('REDIS_PASSWORD'),
    // Only the exact text "true" enables TLS. The text "false" disables it.
    tls: get('REDIS_TLS') === 'true',
  },
  redisPrefix: isTest ? settings.REDIS_PREFIX : '',
  jwtSecret: get('JWT_SECRET'),
  jwtExpiresIn: get('JWT_EXPIRES_IN', '1h'),
  port: Number(get('PORT', 4000)),
  clientOrigin: get('CLIENT_ORIGIN', 'http://localhost:5173'),
  holdSeconds: getNumber('HOLD_SECONDS', 300),
  sweepIntervalMs: getNumber('SWEEP_INTERVAL_MS', 1000),
  naiveRoutes: get('NAIVE_ROUTES') === 'true', // off unless it is exactly "true"
}
