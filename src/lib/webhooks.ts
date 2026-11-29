export interface WebhookEndpoint {
  id: string
  url: string
  createdAt: number
  secretPreview: string
}

export interface WebhookDelivery {
  id: string
  endpointId: string
  type: 'payment.received' | 'payment.test'
  status: 'pending' | 'delivered' | 'failed'
  attempts: number
  nextAttemptAt: number
  lastStatusCode?: number
  lastError?: string
  createdAt: number
  deliveredAt?: number
  txHash: string | null
  amount: string | null
}

export interface ServiceHealth {
  ok: boolean
  head?: number
  cursor?: number
  behind?: number
  skippedBlocks: number
  scanError?: string
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, options: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'content-type': 'application/json',
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, 'The webhook service is unreachable.')
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string }
  if (!response.ok) throw new ApiError(response.status, data.error ?? 'Request failed.')
  return data as T
}

export const SAMPLE_PAYLOAD = `{
  "id": "evt_9b8bc063543d4e25d7a9d527_ab12cd",
  "type": "payment.received",
  "createdAt": "2026-11-29T10:17:34.120Z",
  "data": {
    "merchant": "0x…your wallet",
    "from": "0x…payer",
    "amount": "12.5",
    "amountBaseUnits": "12500000",
    "token": "USDC",
    "tokenDecimals": 6,
    "chainId": 5042002,
    "txHash": "0x…",
    "logIndex": 0,
    "blockNumber": 74702560
  }
}`

export const VERIFY_SNIPPET = `import crypto from 'node:crypto'

// rawBody: the exact request body text, before any JSON parsing
function verify(rawBody, signatureHeader, secret) {
  const [t, v1] = signatureHeader.split(',').map((part) => part.split('=')[1])
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false
  const expected = crypto.createHmac('sha256', secret).update(t + '.' + rawBody).digest('hex')
  return expected.length === v1.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))
}
// Header: Duopay-Signature: t=<unix seconds>,v1=<hex hmac>
// De-duplicate on the event "id": the same event can be delivered more than once.`
