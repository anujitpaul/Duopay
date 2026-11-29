import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { Loader2 } from 'lucide-react'
import { Amount } from '@/onchain-money'
import {
  ARBITER_WINDOW_S,
  DELIVERY_WINDOW_S,
  ESCROW_ADDRESS,
  REVIEW_WINDOW_S,
  STATUS_LABEL,
  formatDuration,
  isFinal,
  type ListingView,
  type OrderView,
} from '@/lib/escrow'
import { escrowAbi } from '@/lib/escrowAbi'
import { TARGET_CHAIN_ID, addressUrl } from '@/lib/network'
import { shortAddress, withGrouping } from '@/lib/format'
import { useEscrowTx, useNow } from '@/hooks/useEscrow'
import { usdc } from './ListingCard'

/** First click arms the action, the second sends it. Disarms itself after a few seconds. */
function ConfirmButton({ label, confirmLabel, onConfirm, busy, disabled, tone = 'primary' }: { label: string; confirmLabel: string; onConfirm: () => void; busy: boolean; disabled: boolean; tone?: 'primary' | 'ghost' }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 4_000)
    return () => clearTimeout(timer)
  }, [armed])
  return (
    <button
      className={`btn ${tone === 'primary' ? 'btn-primary' : 'btn-ghost'} !min-h-10 !px-4 text-xs`}
      disabled={disabled}
      onClick={() => {
        if (!armed) return setArmed(true)
        setArmed(false)
        onConfirm()
      }}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
      {armed ? confirmLabel : label}
    </button>
  )
}

export function OrderCard({ order, listing }: { order: OrderView; listing?: ListingView }) {
  const { address } = useAccount()
  const tx = useEscrowTx()
  const now = useNow()
  const [split, setSplit] = useState('')

  const me = address?.toLowerCase()
  const isBuyer = order.buyer.toLowerCase() === me
  const isSeller = order.seller.toLowerCase() === me
  const isArbiter = order.arbiter.toLowerCase() === me
  const roles = [isBuyer && 'Buyer', isSeller && 'Seller', isArbiter && 'Arbiter'].filter(Boolean).join(' and ')
  const amount = usdc(order.amount)
  const busy = tx.busy !== undefined

  const deliveryEnds = order.fundedAt + DELIVERY_WINDOW_S
  const reviewEnds = order.deliveredAt + REVIEW_WINDOW_S
  const arbiterEnds = order.disputedAt + ARBITER_WINDOW_S

  const send = (key: string, label: string, functionName: 'markDelivered' | 'release' | 'claimAfterReview' | 'refund' | 'reclaimUndelivered' | 'dispute' | 'resolveExpired') =>
    tx.run(key, label, () => tx.write({ address: ESCROW_ADDRESS as `0x${string}`, abi: escrowAbi, functionName, args: [order.id], chainId: TARGET_CHAIN_ID }))

  const resolve = (toSeller: bigint) =>
    tx.run('resolve', 'Dispute ruling', () =>
      tx.write({ address: ESCROW_ADDRESS as `0x${string}`, abi: escrowAbi, functionName: 'resolve', args: [order.id, toSeller], chainId: TARGET_CHAIN_ID }),
    )

  let note: string | undefined
  if (order.status === 'Funded') note = now < deliveryEnds ? `Seller has ${formatDuration(deliveryEnds - now)} left to deliver.` : 'Delivery deadline passed. The buyer can reclaim.'
  if (order.status === 'Delivered') note = now < reviewEnds ? `Review window closes in ${formatDuration(reviewEnds - now)}.` : 'Review window ended. The seller can claim payment.'
  if (order.status === 'Disputed') note = now < arbiterEnds ? `Arbiter has ${formatDuration(arbiterEnds - now)} to rule.` : 'Arbiter timed out. The buyer can be refunded.'

  const customSplit = (() => {
    if (!split) return undefined
    try {
      const raw = Amount.parse(split, amount.decimals).raw
      return raw >= 0n && raw <= order.amount ? raw : undefined
    } catch {
      return undefined
    }
  })()

  const actions: ReactNode[] = []
  if (isBuyer && (order.status === 'Funded' || order.status === 'Delivered')) {
    actions.push(<ConfirmButton key="release" label="Release payment" confirmLabel="Confirm: pay seller" busy={tx.busy === 'release'} disabled={busy} onConfirm={() => void send('release', 'Release', 'release')} />)
  }
  if (isBuyer && order.status === 'Delivered' && now < reviewEnds) {
    actions.push(<ConfirmButton key="dispute" tone="ghost" label="Open dispute" confirmLabel="Confirm dispute" busy={tx.busy === 'dispute'} disabled={busy} onConfirm={() => void send('dispute', 'Dispute', 'dispute')} />)
  }
  if (isBuyer && order.status === 'Funded' && now >= deliveryEnds) {
    actions.push(<ConfirmButton key="reclaim" label="Reclaim my USDC" confirmLabel="Confirm reclaim" busy={tx.busy === 'reclaim'} disabled={busy} onConfirm={() => void send('reclaim', 'Reclaim', 'reclaimUndelivered')} />)
  }
  if (isSeller && order.status === 'Funded' && now < deliveryEnds) {
    actions.push(<ConfirmButton key="deliver" label="Mark as delivered" confirmLabel="Confirm delivered" busy={tx.busy === 'deliver'} disabled={busy} onConfirm={() => void send('deliver', 'Delivery', 'markDelivered')} />)
  }
  if (isSeller && order.status === 'Delivered' && now >= reviewEnds) {
    actions.push(<ConfirmButton key="claim" label="Claim payment" confirmLabel="Confirm claim" busy={tx.busy === 'claim'} disabled={busy} onConfirm={() => void send('claim', 'Claim', 'claimAfterReview')} />)
  }
  if (isSeller && !isFinal(order.status)) {
    actions.push(<ConfirmButton key="refund" tone="ghost" label="Refund buyer" confirmLabel="Confirm refund" busy={tx.busy === 'refund'} disabled={busy} onConfirm={() => void send('refund', 'Refund', 'refund')} />)
  }
  if (order.status === 'Disputed' && now >= arbiterEnds) {
    actions.push(<ConfirmButton key="expired" label="Refund buyer (arbiter timed out)" confirmLabel="Confirm refund" busy={tx.busy === 'expired'} disabled={busy} onConfirm={() => void send('expired', 'Refund', 'resolveExpired')} />)
  }

  const finalTone = order.status === 'Released' || order.status === 'Resolved' ? 'success' : order.status === 'Refunded' ? 'muted' : order.status === 'Disputed' ? 'danger' : 'warn'

  return (
    <li className="card rounded-3xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{listing?.title ?? `Listing #${order.listingId}`}</p>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            Order #{order.id.toString()} · you are {roles}
          </p>
        </div>
        <div className="text-right">
          <p className="display text-lg font-bold tabular-nums">{withGrouping(amount.toString())} USDC</p>
          <span
            className="mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-semibold"
            style={{
              background: finalTone === 'success' ? 'var(--success-bg)' : finalTone === 'danger' ? 'var(--danger-bg)' : finalTone === 'warn' ? 'var(--warn-bg)' : 'var(--surface-muted)',
              color: finalTone === 'success' ? 'var(--success)' : finalTone === 'danger' ? 'var(--danger)' : finalTone === 'warn' ? 'var(--warn)' : 'var(--muted)',
            }}
          >
            {STATUS_LABEL[order.status]}
          </span>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        {(
          [
            ['Buyer', order.buyer],
            ['Seller', order.seller],
            ['Arbiter', order.arbiter],
          ] as const
        ).map(([name, who]) => (
          <div key={name}>
            <dt style={{ color: 'var(--muted)' }}>{name}</dt>
            <dd>
              <a href={addressUrl(who)} target="_blank" rel="noopener noreferrer" className="mono" title={who}>
                {shortAddress(who)}
              </a>
            </dd>
          </div>
        ))}
      </dl>

      {note && <p className="mt-3 text-xs" style={{ color: 'var(--muted)' }}>{note}</p>}

      {isArbiter && order.status === 'Disputed' && (
        <div className="inner mt-3 rounded-2xl p-3">
          <p className="text-xs font-semibold">You decide this dispute</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <ConfirmButton label="Pay seller in full" confirmLabel="Confirm: seller gets all" busy={tx.busy === 'resolve'} disabled={busy} onConfirm={() => void resolve(order.amount)} />
            <ConfirmButton tone="ghost" label="Refund buyer in full" confirmLabel="Confirm: buyer gets all" busy={tx.busy === 'resolve'} disabled={busy} onConfirm={() => void resolve(0n)} />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className="field inner flex flex-1 items-center rounded-xl px-3">
              <input
                inputMode="decimal"
                value={split}
                onChange={(e) => {
                  const next = e.target.value.replace(/,/g, '.')
                  if (next === '' || /^\d*\.?\d*$/.test(next)) setSplit(next)
                }}
                placeholder="USDC to seller (rest to buyer)"
                aria-label="Custom amount to seller"
                className="w-full bg-transparent py-2 text-xs outline-none"
              />
            </div>
            <ConfirmButton tone="ghost" label="Split" confirmLabel="Confirm split" busy={tx.busy === 'resolve'} disabled={busy || customSplit === undefined} onConfirm={() => customSplit !== undefined && void resolve(customSplit)} />
          </div>
        </div>
      )}

      {actions.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
    </li>
  )
}
