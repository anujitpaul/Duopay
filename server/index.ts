import crypto from 'node:crypto'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { AuthError, sessionFor, signIn } from './auth'
import { ALLOW_PRIVATE_TARGETS, CHAIN_ID, MAX_BODY_BYTES, MAX_ENDPOINTS_PER_MERCHANT, PORT } from './config'
import { TargetError, assertSafeTarget, enqueue, makeEventId, newSecret, startWorker } from './deliver'
import { currentHead, scanStatus, startScanner } from './scanner'
import { getState, loadState, saveSoon } from './store'

loadState()

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new TargetError('Request body is too large.')
    chunks.push(chunk as Buffer)
  }
  if (size === 0) return {}
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    throw new TargetError('Request body must be JSON.')
  }
}

// Sign-in attempts are rate limited because every proxied request shares one source address.
let authWindowStart = Date.now()
let authCount = 0
const authAllowed = () => {
  if (Date.now() - authWindowStart > 60_000) {
    authWindowStart = Date.now()
    authCount = 0
  }
  authCount += 1
  return authCount <= 30
}

const publicEndpoint = (endpoint: ReturnType<typeof getState>['endpoints'][number]) => ({
  id: endpoint.id,
  url: endpoint.url,
  createdAt: endpoint.createdAt,
  secretPreview: `${endpoint.secret.slice(0, 10)}…${endpoint.secret.slice(-4)}`,
})

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const method = req.method ?? 'GET'
  const path = url.pathname.replace(/\/+$/, '') || '/'

  if (method === 'GET' && path === '/health') {
    const head = scanStatus.head
    const cursor = scanStatus.cursor
    return json(res, 200, {
      ok: true,
      chainId: CHAIN_ID,
      head,
      cursor,
      behind: head !== undefined && cursor !== undefined ? Math.max(0, head - cursor) : undefined,
      skippedBlocks: scanStatus.skippedBlocks,
      scanError: scanStatus.lastError,
    })
  }

  if (method === 'POST' && path === '/auth') {
    if (!authAllowed()) return json(res, 429, { error: 'Too many sign-in attempts. Wait a minute.' })
    const session = await signIn(await readJson(req))
    return json(res, 200, session)
  }

  const merchant = sessionFor(req.headers.authorization)
  if (!merchant) return json(res, 401, { error: 'Sign in with your wallet first.' })
  const state = getState()
  const mine = state.endpoints.filter((endpoint) => endpoint.merchant === merchant)

  if (method === 'GET' && path === '/endpoints') return json(res, 200, { endpoints: mine.map(publicEndpoint) })

  if (method === 'POST' && path === '/endpoints') {
    const body = await readJson(req)
    if (typeof body.url !== 'string') throw new TargetError('Enter the URL that should receive webhooks.')
    if (mine.length >= MAX_ENDPOINTS_PER_MERCHANT) throw new TargetError(`You can register up to ${MAX_ENDPOINTS_PER_MERCHANT} endpoints.`)
    const target = await assertSafeTarget(body.url.trim())
    const endpoint = {
      id: crypto.randomBytes(8).toString('hex'),
      merchant,
      url: target.toString(),
      secret: newSecret(),
      createdAt: Date.now(),
      fromBlock: await currentHead(),
    }
    state.endpoints.push(endpoint)
    saveSoon()
    // The signing secret is returned only here.
    return json(res, 201, { endpoint: publicEndpoint(endpoint), secret: endpoint.secret })
  }

  const match = /^\/endpoints\/([a-f0-9]{16})(?:\/(test))?$/.exec(path)
  if (match) {
    const endpoint = mine.find((entry) => entry.id === match[1])
    if (!endpoint) return json(res, 404, { error: 'Endpoint not found.' })

    if (method === 'DELETE' && !match[2]) {
      state.endpoints = state.endpoints.filter((entry) => entry.id !== endpoint.id)
      for (const delivery of state.deliveries) {
        if (delivery.endpointId === endpoint.id && delivery.status === 'pending') {
          delivery.status = 'failed'
          delivery.lastError = 'Endpoint was removed'
        }
      }
      saveSoon()
      return json(res, 200, { ok: true })
    }

    if (method === 'POST' && match[2] === 'test') {
      const eventId = makeEventId([endpoint.id, 'test', String(Date.now()), crypto.randomBytes(4).toString('hex')])
      const delivery = enqueue(
        endpoint,
        'payment.test',
        eventId,
        { test: true, merchant: endpoint.merchant, amount: '1', amountBaseUnits: '1000000', token: 'USDC', tokenDecimals: 6, chainId: CHAIN_ID, txHash: null },
        { txHash: null, amount: '1' },
      )
      return json(res, 202, { id: delivery?.id })
    }
  }

  if (method === 'GET' && path === '/deliveries') {
    const deliveries = state.deliveries
      .filter((delivery) => delivery.merchant === merchant)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30)
      .map(({ body: _body, ...rest }) => rest)
    return json(res, 200, { deliveries })
  }

  return json(res, 404, { error: 'Not found.' })
}

const server = http.createServer((req, res) => {
  route(req, res).catch((error: unknown) => {
    if (error instanceof AuthError) return json(res, 401, { error: error.message })
    if (error instanceof TargetError) return json(res, 400, { error: error.message })
    console.error('Unhandled error:', (error as Error).message)
    return json(res, 500, { error: 'Something went wrong.' })
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Duopay webhook service listening on 127.0.0.1:${PORT}${ALLOW_PRIVATE_TARGETS ? ' (private targets allowed: development only)' : ''}`)
  startScanner()
  startWorker()
})
