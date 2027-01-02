// The address that the login and sign-up limits count.
import { isIP, isIPv4 } from 'node:net'

// One home often has a huge range of IPv6 addresses, all with the same first half (/64).
// So only that half counts. An IPv4 address stays whole.
export function toCounted(address) {
  const plain = address.replace(/^::ffff:(?=\d+\.)/i, '') // IPv4 written as IPv6
  if (isIPv4(plain)) return plain
  // "::" stands for as many zeros as are missing
  const [start, end] = plain.split('::').map((part) => part.split(':').filter(Boolean))
  const groups = end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')
}

let hasWarned = false

// On Render, requests come through Cloudflare, which writes the visitor's address into CF-Connecting-IP.
// X-Forwarded-For is never used, because a visitor can send a false one. That is also why Express's
// "trust proxy" stays off. Anywhere else CF-Connecting-IP could be false too, so it is ignored there.
export function visitorAddress(req) {
  const connection = req.socket.remoteAddress ?? ''
  if (!req.app.get('behindRender')) return toCounted(connection)

  const fromCloudflare = req.get('cf-connecting-ip') ?? ''
  if (isIP(fromCloudflare)) return toCounted(fromCloudflare)

  // The header is missing. The connection then belongs to Render's proxy, so ALL visitors share its
  // counters: 5 wrong passwords for one email block that email for everyone, and 100 block every login
  // for up to 15 minutes. That is bad, but the limits still hold. Trusting X-Forwarded-For here would
  // let anyone avoid them. The warning appears once and never contains an address.
  if (!hasWarned) console.warn('Warning: CF-Connecting-IP is missing, so all visitors share the login limits')
  hasWarned = true
  return toCounted(connection)
}
