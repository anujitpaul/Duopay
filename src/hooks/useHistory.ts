import { useEffect, useRef } from 'react'
import { useAccount, usePublicClient } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { erc20Abi, getAddress, parseEventLogs, type PublicClient } from 'viem'
import { Amount, gasTokenDecimalsFor, usdcDecimalsFor } from '@/onchain-money'
import { EXPLORER_BASE, TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'
import { useUsdcBalance } from './useUsdcBalance'

export interface HistoryItem {
  key: string
  hash: `0x${string}`
  type: 'sent' | 'received'
  counterparty: `0x${string}`
  amount: Amount
  timestamp: string
  /** Every row here was matched to a successful receipt and a USDC Transfer log read from the RPC. */
  status: 'confirmed'
}

interface ExplorerTransfer {
  transaction_hash: string
  log_index: number
  timestamp: string
  token_type: string
  from: { hash: string }
  to: { hash: string }
  token: { address_hash: string }
  total: { value: string | null }
}

export class HistoryError extends Error {
  readonly kind: 'rate-limit' | 'index' | 'rpc'
  constructor(kind: 'rate-limit' | 'index' | 'rpc', message: string) {
    super(message)
    this.kind = kind
  }
}

const PAGE_SIZE = 15
// Arc's system emitter for native USDC Transfer logs (docs.arc.io, EVM differences).
const SYSTEM_EMITTER = '0xfffffffffffffffffffffffffffffffffffffffe'

type Verified = { state: 'ok'; item: HistoryItem } | { state: 'invalid' } | { state: 'error' }

async function verify(client: PublicClient, me: `0x${string}`, row: ExplorerTransfer): Promise<Verified> {
  try {
    const hash = row.transaction_hash as `0x${string}`
    const receipt = await client.getTransactionReceipt({ hash })
    if (receipt.status !== 'success') return { state: 'invalid' }

    const from = getAddress(row.from.hash)
    const to = getAddress(row.to.hash)
    const value = BigInt(row.total.value ?? '0')
    const logs = parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', logs: receipt.logs })
    // Arc logs USDC movements from a system emitter in the 18-decimal native view; the
    // ERC-20 contract itself would log the 6-decimal view. Accept either, never anything else.
    const nativeValue = Amount.fromRaw(value, usdcDecimalsFor(TARGET_CHAIN_ID)).toDecimals(gasTokenDecimalsFor(TARGET_CHAIN_ID)).raw
    const match = logs.find((log) => {
      const emitter = log.address.toLowerCase()
      const expected = emitter === SYSTEM_EMITTER ? nativeValue : emitter === USDC_ADDRESS.toLowerCase() ? value : undefined
      return expected !== undefined && log.args.from === from && log.args.to === to && log.args.value === expected
    })
    if (!match) return { state: 'invalid' }

    const received = to === me && from !== me
    return {
      state: 'ok',
      item: {
        key: `${hash}-${row.log_index}`,
        hash,
        type: received ? 'received' : 'sent',
        counterparty: received ? from : to,
        amount: Amount.fromRaw(value, usdcDecimalsFor(TARGET_CHAIN_ID)),
        timestamp: row.timestamp,
        status: 'confirmed',
      },
    }
  } catch {
    return { state: 'error' }
  }
}

export async function loadHistory(client: PublicClient, address: `0x${string}`): Promise<HistoryItem[]> {
  let response: Response
  try {
    response = await fetch(`${EXPLORER_BASE}/api/v2/addresses/${address}/token-transfers?type=ERC-20`)
  } catch {
    throw new HistoryError('index', 'Could not reach the Arc explorer index.')
  }
  if (response.status === 429) throw new HistoryError('rate-limit', 'The explorer is busy. Try again in a moment.')
  if (!response.ok) throw new HistoryError('index', 'The explorer could not return your history.')

  const json = (await response.json()) as { items?: ExplorerTransfer[] }
  const usdc = USDC_ADDRESS.toLowerCase()
  const rows = (json.items ?? [])
    .filter((row) => row.token_type === 'ERC-20' && row.token.address_hash.toLowerCase() === usdc)
    .slice(0, PAGE_SIZE)

  const results = await Promise.all(rows.map((row) => verify(client, address, row)))
  if (rows.length > 0 && results.every((result) => result.state === 'error')) {
    throw new HistoryError('rpc', 'Could not verify transactions on Arc. Check your connection and retry.')
  }
  return results.flatMap((result) => (result.state === 'ok' ? [result.item] : []))
}

export function useHistory() {
  const { address } = useAccount()
  const client = usePublicClient({ chainId: TARGET_CHAIN_ID })
  const { amount: balance } = useUsdcBalance()

  const query = useQuery({
    queryKey: ['duopay-history', address],
    enabled: Boolean(address && client),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: () => loadHistory(client as PublicClient, address as `0x${string}`),
  })

  // A balance change means a transfer landed, so refresh the list.
  const lastBalance = useRef<bigint | undefined>(undefined)
  const { refetch } = query
  useEffect(() => {
    const raw = balance?.raw
    if (raw === undefined) return
    if (lastBalance.current !== undefined && lastBalance.current !== raw) void refetch()
    lastBalance.current = raw
  }, [balance?.raw, refetch])

  return query
}
