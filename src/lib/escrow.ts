import { isAddress } from 'viem'

const configured = import.meta.env.VITE_ESCROW_ADDRESS as string | undefined

/** Set `VITE_ESCROW_ADDRESS` in .env after the escrow contract is deployed. */
export const ESCROW_ADDRESS: `0x${string}` | undefined = configured && isAddress(configured) ? configured : undefined

// Mirrors the constants in DuopayEscrow.sol.
export const DAY = 86_400
export const DELIVERY_WINDOW_S = 14 * DAY
export const REVIEW_WINDOW_S = 3 * DAY
export const ARBITER_WINDOW_S = 30 * DAY

export const STATUS_NAMES = ['None', 'Funded', 'Delivered', 'Disputed', 'Released', 'Refunded', 'Resolved'] as const
export type StatusName = (typeof STATUS_NAMES)[number]

export interface ListingView {
  id: bigint
  seller: `0x${string}`
  arbiter: `0x${string}`
  price: bigint
  active: boolean
  title: string
  description: string
}

export interface OrderView {
  id: bigint
  listingId: bigint
  buyer: `0x${string}`
  seller: `0x${string}`
  arbiter: `0x${string}`
  amount: bigint
  status: StatusName
  fundedAt: number
  deliveredAt: number
  disputedAt: number
}

export const STATUS_LABEL: Record<StatusName, string> = {
  None: 'Unknown',
  Funded: 'Paid, awaiting delivery',
  Delivered: 'Delivered, in review',
  Disputed: 'In dispute',
  Released: 'Completed',
  Refunded: 'Refunded',
  Resolved: 'Resolved by arbiter',
}

export const isFinal = (status: StatusName) => status === 'Released' || status === 'Refunded' || status === 'Resolved'

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return 'now'
  const days = Math.floor(seconds / DAY)
  const hours = Math.floor((seconds % DAY) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${Math.max(1, minutes)}m`
}
