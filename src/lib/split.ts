import { isAddress, zeroAddress } from 'viem'
import type { Amount } from '@/onchain-money'
import { USDC_ADDRESS } from '@/lib/network'

export const MAX_RECIPIENTS = 10
export type SplitMode = 'equal' | 'percent'

export interface SplitEntry {
  key: number
  address: string
  percent: string
}

/** "33.33" becomes 3333 basis points. Returns undefined for anything else. */
export function percentToBps(text: string): number | undefined {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim())
  if (!match) return undefined
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

export function validateAddress(value: string, self: string | undefined, others: string[]): string | undefined {
  const v = value.trim()
  if (!v) return undefined
  if (!isAddress(v)) return 'Not a valid wallet address.'
  const lower = v.toLowerCase()
  if (lower === zeroAddress) return 'This address cannot receive funds.'
  if (lower === USDC_ADDRESS.toLowerCase()) return 'This is the USDC token contract.'
  if (self && lower === self.toLowerCase()) return 'This is your own wallet.'
  if (others.some((other) => other.trim().toLowerCase() === lower)) return 'Duplicate recipient.'
  return undefined
}

export interface SharesResult {
  shares?: bigint[]
  error?: string
}

/**
 * Splits `total` across the entries in whole microdollars. Rounding leftovers are
 * handed out one unit at a time from the first recipient, so shares always add up
 * to exactly the total.
 */
export function computeShares(total: Amount, mode: SplitMode, entries: SplitEntry[]): SharesResult {
  const count = entries.length
  if (count === 0) return { error: 'Add at least one recipient.' }

  let weights: bigint[]
  if (mode === 'equal') {
    weights = entries.map(() => 1n)
  } else {
    const bps = entries.map((entry) => percentToBps(entry.percent))
    if (bps.some((value) => value === undefined)) return { error: 'Enter a percentage for every recipient, up to 2 decimals.' }
    const sum = (bps as number[]).reduce((a, b) => a + b, 0)
    if (sum !== 10_000) return { error: `Percentages add up to ${(sum / 100).toFixed(2)}%. They must total 100%.` }
    weights = (bps as number[]).map((value) => BigInt(value))
  }

  const weightTotal = weights.reduce((a, b) => a + b, 0n)
  const shares = weights.map((weight) => (total.raw * weight) / weightTotal)
  let leftover = total.raw - shares.reduce((a, b) => a + b, 0n)
  for (let i = 0; leftover > 0n; i = (i + 1) % count) {
    shares[i] += 1n
    leftover -= 1n
  }
  if (shares.some((share) => share <= 0n)) return { error: 'The amount is too small to split between this many recipients.' }
  return { shares }
}
