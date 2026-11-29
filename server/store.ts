import fs from 'node:fs'
import path from 'node:path'
import { DATA_FILE } from './config'

export interface Endpoint {
  id: string
  merchant: string
  url: string
  secret: string
  createdAt: number
  /** Only payments in blocks after this are delivered. */
  fromBlock: number
}

export type DeliveryStatus = 'pending' | 'delivered' | 'failed'

export interface Delivery {
  id: string
  endpointId: string
  merchant: string
  type: 'payment.received' | 'payment.test'
  /** The exact JSON text that is signed and sent, so every retry is byte-identical. */
  body: string
  txHash: string | null
  amount: string | null
  status: DeliveryStatus
  attempts: number
  nextAttemptAt: number
  lastStatusCode?: number
  lastError?: string
  createdAt: number
  deliveredAt?: number
}

interface State {
  version: 1
  cursor?: number
  endpoints: Endpoint[]
  deliveries: Delivery[]
}

const MAX_DELIVERIES = 1_000
let state: State = { version: 1, endpoints: [], deliveries: [] }
let timer: ReturnType<typeof setTimeout> | undefined

export const getState = () => state

/** Loads state. A damaged file stops the service instead of being replaced, so nothing is lost silently. */
export function loadState() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true, mode: 0o700 })
  if (!fs.existsSync(DATA_FILE)) return
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) as Partial<State>
    if (parsed.version !== 1 || !Array.isArray(parsed.endpoints) || !Array.isArray(parsed.deliveries)) throw new Error('unexpected shape')
    state = { version: 1, cursor: parsed.cursor, endpoints: parsed.endpoints, deliveries: parsed.deliveries }
  } catch (error) {
    console.error(`State file ${DATA_FILE} could not be read (${(error as Error).message}). Fix or move it, then restart. Nothing was changed.`)
    process.exit(1)
  }
}

export function flush() {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (state.deliveries.length > MAX_DELIVERIES) {
    const open = state.deliveries.filter((d) => d.status === 'pending')
    const done = state.deliveries.filter((d) => d.status !== 'pending').sort((a, b) => b.createdAt - a.createdAt)
    state.deliveries = [...open, ...done.slice(0, Math.max(0, MAX_DELIVERIES - open.length))]
  }
  const tmp = `${DATA_FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
  fs.renameSync(tmp, DATA_FILE)
}

export function saveSoon() {
  if (timer) return
  timer = setTimeout(flush, 200)
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    flush()
    process.exit(0)
  })
}
