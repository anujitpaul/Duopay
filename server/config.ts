import path from 'node:path'
import { getChain } from '../src/onchain-facts'

export const CHAIN_ID = 5042002
/** Key used by the sandbox RPC proxy for this chain. */
export const RPC_CHAIN_KEY = 'Arc_Testnet'

export const PORT = Number(process.env.WEBHOOK_PORT ?? 3001)
/** Development only: lets webhooks target localhost and private addresses. Never enable in production. */
export const ALLOW_PRIVATE_TARGETS = process.env.WEBHOOK_ALLOW_PRIVATE === '1'
export const DATA_FILE = process.env.WEBHOOK_DATA_FILE ?? path.join(process.cwd(), 'server', 'data', 'state.json')

// Arc logs every USDC Transfer from this system emitter, in the 18-decimal native view (docs.arc.io, USDC system events).
export const SYSTEM_EMITTER = '0xfffffffffffffffffffffffffffffffffffffffe' as const // arc-studio-allow-onchain-literal
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' as const

/** eth_getLogs accepted 5,000 blocks and rejected 20,000 when measured on Arc Testnet; stay well under. */
export const LOG_RANGE = 2_000
/** If the service was down longer than this, older blocks are skipped and the gap is reported. */
export const MAX_CATCH_UP_BLOCKS = 50_000
export const POLL_MS = 1_500

export const MAX_ENDPOINTS_PER_MERCHANT = 5
export const MAX_BODY_BYTES = 8_192

export function resolveRpcUrl(): string {
  const proxyChains = (process.env.RPC_PROXY_CHAINS || '').split(',')
  const fromEnv =
    process.env['RPC_URL_' + RPC_CHAIN_KEY] ||
    (process.env.RPC_PROXY_BASE_URL && proxyChains.indexOf(RPC_CHAIN_KEY) !== -1
      ? process.env.RPC_PROXY_BASE_URL + '/api/rpc/' + RPC_CHAIN_KEY + '?_rpc_token=' + process.env.RPC_PROXY_TOKEN
      : undefined)
  if (fromEnv) return fromEnv
  const fallback = getChain(CHAIN_ID)?.rpcUrls[0]
  if (!fallback) throw new Error(`No RPC URL known for chain ${CHAIN_ID}`)
  return fallback
}
