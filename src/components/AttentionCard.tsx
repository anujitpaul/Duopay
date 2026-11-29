import { useMemo, type ReactNode } from 'react'
import { useAccount } from 'wagmi'
import { BellRing, CheckCircle2, ChevronRight, Hourglass, Store } from 'lucide-react'
import { ARBITER_WINDOW_S, DELIVERY_WINDOW_S, ESCROW_ADDRESS, REVIEW_WINDOW_S, formatDuration } from '@/lib/escrow'
import { loadRequests, matchPayments } from '@/lib/merchant'
import { withGrouping } from '@/lib/format'
import { useCredit, useMyOrders, useNow } from '@/hooks/useEscrow'
import { useHistory } from '@/hooks/useHistory'
import { usdc } from './ListingCard'
import type { View } from './Header'

interface Item {
  key: string
  text: ReactNode
  hint?: string
  view: View
  urgent?: boolean
}

export function AttentionCard({ onNavigate }: { onNavigate: (v: View) => void }) {
  const { address, isConnected } = useAccount()
  const { orders } = useMyOrders()
  const credit = useCredit()
  const history = useHistory()
  const now = useNow()

  const items = useMemo(() => {
    const out: Item[] = []
    const me = address?.toLowerCase()

    if (ESCROW_ADDRESS) {
      for (const order of orders) {
        const isBuyer = order.buyer.toLowerCase() === me
        const isSeller = order.seller.toLowerCase() === me
        const isArbiter = order.arbiter.toLowerCase() === me
        const deliveryEnds = order.fundedAt + DELIVERY_WINDOW_S
        const reviewEnds = order.deliveredAt + REVIEW_WINDOW_S
        const arbiterEnds = order.disputedAt + ARBITER_WINDOW_S
        const id = order.id.toString()

        if (order.status === 'Funded' && isSeller && now < deliveryEnds) out.push({ key: `d${id}`, text: `Deliver order #${id}`, hint: `${formatDuration(deliveryEnds - now)} left`, view: 'marketplace', urgent: deliveryEnds - now < 2 * 86_400 })
        if (order.status === 'Funded' && isBuyer && now >= deliveryEnds) out.push({ key: `r${id}`, text: `Reclaim your USDC on order #${id}`, hint: 'Not delivered in time', view: 'marketplace', urgent: true })
        if (order.status === 'Delivered' && isBuyer && now < reviewEnds) out.push({ key: `v${id}`, text: `Review delivery for order #${id}`, hint: `Closes in ${formatDuration(reviewEnds - now)}`, view: 'marketplace', urgent: reviewEnds - now < 86_400 })
        if (order.status === 'Delivered' && isSeller && now >= reviewEnds) out.push({ key: `c${id}`, text: `Claim payment for order #${id}`, hint: 'Review window ended', view: 'marketplace' })
        if (order.status === 'Disputed' && isArbiter) out.push({ key: `a${id}`, text: `Rule on dispute for order #${id}`, hint: now < arbiterEnds ? `${formatDuration(arbiterEnds - now)} left` : 'Past the deadline', view: 'marketplace', urgent: true })
        if (order.status === 'Disputed' && isBuyer && now >= arbiterEnds) out.push({ key: `x${id}`, text: `Refund available on order #${id}`, hint: 'Arbiter timed out', view: 'marketplace' })
      }
      if (credit.data && credit.data > 0n) {
        out.push({ key: 'credit', text: `Withdraw ${withGrouping(usdc(credit.data).toString())} USDC waiting for you`, view: 'marketplace', urgent: true })
      }
    }

    if (address) {
      const requests = loadRequests(address)
      if (requests.length > 0) {
        const matches = matchPayments(requests, history.data ?? [])
        const waiting = requests.filter((request) => !matches.has(request.id)).length
        if (waiting > 0) out.push({ key: 'merchant', text: `${waiting} payment ${waiting === 1 ? 'request' : 'requests'} awaiting payment`, view: 'merchant' })
      }
    }
    return out
  }, [address, orders, credit.data, history.data, now])

  if (!isConnected) return null

  return (
    <section className="card rounded-3xl p-5" aria-label="Needs your attention">
      <div className="mb-3 flex items-center gap-2">
        <BellRing className="size-4" style={{ color: 'var(--muted)' }} />
        <h2 className="display text-lg font-semibold">Needs your attention</h2>
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm" style={{ color: 'var(--muted)' }}>
          <CheckCircle2 className="size-4" style={{ color: 'var(--success)' }} /> You are all caught up.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.key}>
              <button className="inner flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:border-[var(--border-strong)]" onClick={() => onNavigate(item.view)}>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full" style={{ background: item.urgent ? 'var(--warn-bg)' : 'var(--surface-strong)', color: item.urgent ? 'var(--warn)' : 'var(--ink)' }}>
                  {item.view === 'merchant' ? <Store className="size-4" /> : <Hourglass className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{item.text}</span>
                  {item.hint && (
                    <span className="block text-xs" style={{ color: 'var(--muted)' }}>
                      {item.hint}
                    </span>
                  )}
                </span>
                <ChevronRight className="size-4 shrink-0" style={{ color: 'var(--subtle)' }} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
