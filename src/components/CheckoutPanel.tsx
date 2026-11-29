import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import type { Checkout } from '@/lib/merchant'
import { NETWORK_NAME } from '@/lib/network'
import { withGrouping } from '@/lib/format'
import { SendPanel } from './SendPanel'

export function InvalidCheckout({ reason, onLeave }: { reason: string; onLeave: () => void }) {
  return (
    <div className="card mx-auto flex w-full max-w-md flex-col items-center rounded-3xl p-8 text-center">
      <AlertTriangle className="mb-3 size-10" style={{ color: 'var(--warn)' }} />
      <h1 className="display text-xl font-semibold">This payment link cannot be used</h1>
      <p className="mt-2 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
        {reason} Ask the merchant for a new link.
      </p>
      <button className="btn btn-primary mt-6 w-full" onClick={onLeave}>
        Go to Duopay
      </button>
    </div>
  )
}

export function CheckoutPanel({ checkout, onLeave }: { checkout: Checkout; onLeave: () => void }) {
  return (
    <div className="mx-auto grid w-full max-w-md gap-4">
      <section className="card rounded-3xl p-6" aria-label="Payment request">
        <p className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
          Payment request
        </p>
        <div className="mt-3 flex items-baseline gap-2">
          <span className="display text-5xl font-bold tabular-nums">{withGrouping(checkout.amount)}</span>
          <span className="flex items-center gap-1.5 text-lg font-medium" style={{ color: 'var(--subtle)' }}>
            <TokenUSDC variant="branded" size={20} /> USDC
          </span>
        </div>
        {checkout.memo && (
          <p className="mt-2 text-sm text-pretty" style={{ color: 'var(--ink-2)' }}>
            {checkout.memo}
          </p>
        )}
        <div className="inner mt-4 rounded-2xl p-3">
          <p className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
            Paying to
          </p>
          <p className="mono mt-1 break-all text-xs">{checkout.to}</p>
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          Check that this address belongs to the merchant before you pay. Payments settle on {NETWORK_NAME} and cannot be reversed.
        </p>
        {checkout.ref && (
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            Ref {checkout.ref}
          </p>
        )}
      </section>

      <SendPanel lock draft={{ id: 0, recipient: checkout.to, amount: checkout.amount }} />

      <button className="min-h-11 text-center text-sm font-semibold" style={{ color: 'var(--accent-hover)' }} onClick={onLeave}>
        Open Duopay wallet
      </button>
    </div>
  )
}
