import { createPublicClient, formatUnits, http, type Hex, type PublicClient } from 'viem'
import { arcTestnet } from 'viem/chains'
import { CHAIN_ID, LOG_RANGE, MAX_CATCH_UP_BLOCKS, POLL_MS, SYSTEM_EMITTER, TRANSFER_TOPIC, resolveRpcUrl } from './config'
import { enqueue, makeEventId } from './deliver'
import { flush, getState, saveSoon } from './store'

export const scanStatus = {
  head: undefined as number | undefined,
  cursor: undefined as number | undefined,
  lastError: undefined as string | undefined,
  skippedBlocks: 0,
}

let client: PublicClient | undefined

export function getClient(): PublicClient {
  // Built on first use and again after an RPC failure, so a refreshed proxy token is picked up on restart.
  client ??= createPublicClient({ chain: arcTestnet, transport: http(resolveRpcUrl()) }) as PublicClient
  return client
}

export async function currentHead(): Promise<number> {
  if (scanStatus.head !== undefined) return scanStatus.head
  scanStatus.head = Number(await getClient().getBlockNumber())
  return scanStatus.head
}

const pad = (address: string) => `0x${address.slice(2).toLowerCase().padStart(64, '0')}` as Hex

interface RawLog {
  topics: Hex[]
  data: Hex
  blockNumber: Hex
  transactionHash: Hex
  logIndex: Hex
}

async function fetchLogs(from: number, to: number, merchants: string[]): Promise<RawLog[]> {
  const out: RawLog[] = []
  for (let i = 0; i < merchants.length; i += 50) {
    const chunk = merchants.slice(i, i + 50).map(pad)
    const logs = (await getClient().request({
      method: 'eth_getLogs',
      params: [
        {
          fromBlock: `0x${from.toString(16)}`,
          toBlock: `0x${to.toString(16)}`,
          address: SYSTEM_EMITTER,
          topics: [TRANSFER_TOPIC, null, chunk],
        },
      ],
    })) as unknown as RawLog[]
    out.push(...logs)
  }
  return out
}

function dispatch(log: RawLog) {
  if (log.topics.length < 3) return
  const from = `0x${log.topics[1].slice(26)}`
  const merchant = `0x${log.topics[2].slice(26)}`.toLowerCase()
  const value = BigInt(log.data)
  if (value === 0n) return
  const blockNumber = Number(BigInt(log.blockNumber))
  const logIndex = Number(BigInt(log.logIndex))

  for (const endpoint of getState().endpoints.filter((entry) => entry.merchant === merchant)) {
    if (blockNumber <= endpoint.fromBlock) continue
    const amount = formatUnits(value, 18)
    enqueue(
      endpoint,
      'payment.received',
      makeEventId([endpoint.id, log.transactionHash, String(logIndex)]),
      {
        merchant: endpoint.merchant,
        from,
        amount,
        amountBaseUnits: (value / 10n ** 12n).toString(),
        token: 'USDC',
        tokenDecimals: 6,
        chainId: CHAIN_ID,
        txHash: log.transactionHash,
        logIndex,
        blockNumber,
      },
      { txHash: log.transactionHash, amount },
    )
  }
}

async function scanOnce() {
  const state = getState()
  const head = Number(await getClient().getBlockNumber())
  scanStatus.head = head

  // First ever run: start at the current head, never at genesis.
  if (state.cursor === undefined) {
    state.cursor = head
    saveSoon()
  }
  if (head - state.cursor > MAX_CATCH_UP_BLOCKS) {
    scanStatus.skippedBlocks += head - MAX_CATCH_UP_BLOCKS - state.cursor
    state.cursor = head - MAX_CATCH_UP_BLOCKS
  }

  const merchants = [...new Set(state.endpoints.map((endpoint) => endpoint.merchant))]
  let from = state.cursor + 1
  while (from <= head) {
    const to = Math.min(from + LOG_RANGE - 1, head)
    if (merchants.length > 0) {
      for (const log of await fetchLogs(from, to, merchants)) dispatch(log)
    }
    state.cursor = to
    from = to + 1
    flush()
  }
  scanStatus.cursor = state.cursor
  scanStatus.lastError = undefined
}

export function startScanner() {
  const loop = async () => {
    try {
      await scanOnce()
    } catch (error) {
      client = undefined
      // Never print the RPC URL: it can carry a token.
      scanStatus.lastError = (error as Error).message.split('\n')[0].replace(/https?:\/\/\S+/g, '[rpc]')
    }
    setTimeout(() => void loop(), POLL_MS)
  }
  void loop()
}
