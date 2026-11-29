import { isAddress, zeroAddress } from 'viem'
import { Amount, parseAmount } from '@/onchain-money'
import { TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'
import { buildShareLink } from '@/lib/share'
import type { HistoryItem } from '@/hooks/useHistory'

export const MEMO_MAX = 80

/** A payment request the merchant created. Public data only: no keys or secrets. */
export interface PaymentRequest {
  id: string
  amount: string
  memo: string
  createdAt: number
}

const storageKey = (merchant: string) => `duopay-merchant-requests:${merchant.toLowerCase()}`

export function loadRequests(merchant: string): PaymentRequest[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(merchant)) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return (parsed as Partial<PaymentRequest>[]).filter(
      (entry): entry is PaymentRequest =>
        typeof entry.id === 'string' &&
        typeof entry.amount === 'string' &&
        typeof entry.memo === 'string' &&
        typeof entry.createdAt === 'number',
    )
  } catch {
    return []
  }
}

export function saveRequests(merchant: string, requests: PaymentRequest[]) {
  try {
    localStorage.setItem(storageKey(merchant), JSON.stringify(requests))
  } catch {
    // storage unavailable; requests simply won't persist
  }
}

export function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Builds the customer-facing link. Rebuilt at display time, never stored. */
export function buildCheckoutLink(merchant: string, request: PaymentRequest): Promise<string> {
  const params = new URLSearchParams({ to: merchant, amount: request.amount, ref: request.id })
  if (request.memo) params.set('memo', request.memo)
  return buildShareLink(`/?${params.toString()}`)
}

export interface Checkout {
  to: `0x${string}`
  amount: string
  memo: string
  ref: string
}

export type CheckoutParse = { state: 'none' } | { state: 'invalid'; reason: string } | { state: 'ok'; checkout: Checkout }

/** Reads a payment link from the page URL. Every field is validated before it is trusted. */
export function parseCheckout(search: string): CheckoutParse {
  const params = new URLSearchParams(search)
  const to = params.get('to')
  if (!to) return { state: 'none' }

  if (!isAddress(to) || to.toLowerCase() === zeroAddress || to.toLowerCase() === USDC_ADDRESS.toLowerCase()) {
    return { state: 'invalid', reason: 'The recipient address in this link is not valid.' }
  }
  let amount: Amount
  try {
    amount = parseAmount(TARGET_CHAIN_ID, params.get('amount') ?? '')
  } catch {
    return { state: 'invalid', reason: 'The amount in this link is not valid.' }
  }
  if (!amount.isPositive()) return { state: 'invalid', reason: 'The amount in this link must be greater than 0.' }

  return {
    state: 'ok',
    checkout: {
      to: to,
      amount: amount.toString(),
      memo: (params.get('memo') ?? '').slice(0, MEMO_MAX),
      ref: (params.get('ref') ?? '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 24),
    },
  }
}

const CLOCK_SKEW_MS = 120_000

/**
 * Pairs each request with a verified incoming transfer of the exact amount that
 * arrived after the request was created. A transfer settles one request only.
 * Transfers carry no order reference, so this is a match, not a proof.
 */
export function matchPayments(requests: PaymentRequest[], items: HistoryItem[]): Map<string, HistoryItem> {
  const incoming = items
    .filter((item) => item.type === 'received')
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  const used = new Set<string>()
  const matches = new Map<string, HistoryItem>()

  for (const request of [...requests].sort((a, b) => a.createdAt - b.createdAt)) {
    let wanted: bigint
    try {
      wanted = parseAmount(TARGET_CHAIN_ID, request.amount).raw
    } catch {
      continue
    }
    const hit = incoming.find(
      (item) => !used.has(item.key) && item.amount.raw === wanted && Date.parse(item.timestamp) >= request.createdAt - CLOCK_SKEW_MS,
    )
    if (hit) {
      used.add(hit.key)
      matches.set(request.id, hit)
    }
  }
  return matches
}
