import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import net from 'node:net'
import { ALLOW_PRIVATE_TARGETS } from './config'
import { getState, saveSoon, type Delivery, type Endpoint } from './store'

export class TargetError extends Error {}

const RETRY_DELAYS_MS = [10_000, 60_000, 300_000, 1_800_000, 7_200_000, 21_600_000]
const REQUEST_TIMEOUT_MS = 10_000
const MAX_PARALLEL = 20

function isPrivateV4(ip: string): boolean {
  const [a, b, c] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

function isPrivateV6(ip: string): boolean {
  const lower = ip.toLowerCase()
  if (lower === '::' || lower === '::1') return true
  if (lower.startsWith('::ffff:') || lower.startsWith('64:ff9b:')) return true
  return /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith('ff')
}

function isPrivateIp(ip: string): boolean {
  return net.isIP(ip) === 6 ? isPrivateV6(ip) : isPrivateV4(ip)
}

/** Rejects anything that is not a public https destination. Runs at registration and again before every send. */
export async function assertSafeTarget(raw: string): Promise<URL> {
  if (raw.length > 500) throw new TargetError('The URL is too long.')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new TargetError('Enter a full URL such as https://example.com/webhooks.')
  }
  if (url.username || url.password) throw new TargetError('Do not put credentials in the URL.')
  if (url.protocol !== 'https:' && !(ALLOW_PRIVATE_TARGETS && url.protocol === 'http:')) {
    throw new TargetError('The URL must start with https://.')
  }
  if (ALLOW_PRIVATE_TARGETS) return url

  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new TargetError('That destination is not allowed.')
  }
  let addresses: string[]
  if (net.isIP(host)) {
    addresses = [host]
  } else {
    try {
      addresses = (await dns.lookup(host, { all: true })).map((entry) => entry.address)
    } catch {
      throw new TargetError('That hostname could not be resolved.')
    }
  }
  if (addresses.length === 0 || addresses.some(isPrivateIp)) throw new TargetError('That destination is not allowed.')
  return url
}

export function newSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`
}

export const sign = (secret: string, timestamp: number, body: string) =>
  crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')

export function makeEventId(parts: string[]): string {
  return `evt_${crypto.createHash('sha256').update(parts.join(':')).digest('hex').slice(0, 24)}`
}

/** Queues an event for an endpoint. The same id is never queued twice. */
export function enqueue(
  endpoint: Endpoint,
  type: Delivery['type'],
  eventId: string,
  data: Record<string, unknown>,
  summary: { txHash: string | null; amount: string | null },
): Delivery | undefined {
  const state = getState()
  const id = `${eventId}_${endpoint.id.slice(0, 6)}`
  if (state.deliveries.some((delivery) => delivery.id === id)) return undefined
  const body = JSON.stringify({ id, type, createdAt: new Date().toISOString(), data })
  const delivery: Delivery = {
    id,
    endpointId: endpoint.id,
    merchant: endpoint.merchant,
    type,
    body,
    txHash: summary.txHash,
    amount: summary.amount,
    status: 'pending',
    attempts: 0,
    nextAttemptAt: Date.now(),
    createdAt: Date.now(),
  }
  state.deliveries.push(delivery)
  saveSoon()
  return delivery
}

async function attempt(delivery: Delivery): Promise<void> {
  const endpoint = getState().endpoints.find((entry) => entry.id === delivery.endpointId)
  if (!endpoint) {
    delivery.status = 'failed'
    delivery.lastError = 'Endpoint was removed'
    return
  }

  delivery.attempts += 1
  let failure: string | undefined
  try {
    const url = await assertSafeTarget(endpoint.url)
    const timestamp = Math.floor(Date.now() / 1000)
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        'content-type': 'application/json',
        'user-agent': 'Duopay-Webhooks/1',
        'duopay-event-id': delivery.id,
        'duopay-signature': `t=${timestamp},v1=${sign(endpoint.secret, timestamp, delivery.body)}`,
      },
      body: delivery.body,
    })
    void response.body?.cancel()
    delivery.lastStatusCode = response.status
    if (response.status >= 200 && response.status < 300) {
      delivery.status = 'delivered'
      delivery.deliveredAt = Date.now()
      delivery.lastError = undefined
      return
    }
    failure = response.status >= 300 && response.status < 400 ? 'Redirects are not followed' : `Receiver answered HTTP ${response.status}`
  } catch (error) {
    delivery.lastStatusCode = undefined
    if (error instanceof TargetError) failure = error.message
    else if ((error as Error).name === 'TimeoutError') failure = 'Receiver did not answer within 10 seconds'
    else failure = 'Could not connect to the receiver'
  }

  delivery.lastError = failure
  const delay = RETRY_DELAYS_MS[delivery.attempts - 1]
  if (delay === undefined) {
    delivery.status = 'failed'
  } else {
    delivery.nextAttemptAt = Date.now() + delay
  }
}

const inFlight = new Set<string>()

/** Starts due deliveries without waiting for them, so one slow receiver never blocks the others. */
function tick() {
  const room = MAX_PARALLEL - inFlight.size
  if (room <= 0) return
  const now = Date.now()
  const due = getState()
    .deliveries.filter((delivery) => delivery.status === 'pending' && delivery.nextAttemptAt <= now && !inFlight.has(delivery.id))
    .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt)
    .slice(0, room)
  for (const delivery of due) {
    inFlight.add(delivery.id)
    void attempt(delivery)
      .catch(() => {
        delivery.lastError = 'Unexpected delivery error'
      })
      .finally(() => {
        inFlight.delete(delivery.id)
        saveSoon()
      })
  }
}

export function startWorker() {
  setInterval(tick, 500)
}
