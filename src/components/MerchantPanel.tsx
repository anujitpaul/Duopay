import { useMemo, useState, type FormEvent } from 'react'
import { TokenUSDC } from '@web3icons/react'
import { Plus, RefreshCw, Store } from 'lucide-react'
import { AmountError, parseAmount } from '@/onchain-money'
import { useHistory } from '@/hooks/useHistory'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { MEMO_MAX, loadRequests, matchPayments, newRequestId, saveRequests, type PaymentRequest } from '@/lib/merchant'
import { NETWORK_NAME, TARGET_CHAIN_ID } from '@/lib/network'
import { shortAddress } from '@/lib/format'
import { ConnectPrompt } from './ConnectPrompt'
import { RequestCard } from './RequestCard'
import { WebhooksSection } from './WebhooksSection'

function Merchant({ merchant }: { merchant: string }) {
  const [requests, setRequests] = useState<PaymentRequest[]>(() => loadRequests(merchant))
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [error, setError] = useState<string>()
  const history = useHistory()

  const matches = useMemo(() => matchPayments(requests, history.data ?? []), [requests, history.data])
  const paidCount = requests.filter((request) => matches.has(request.id)).length

  const persist = (next: PaymentRequest[]) => {
    setRequests(next)
    saveRequests(merchant, next)
  }

  const create = (event: FormEvent) => {
    event.preventDefault()
    try {
      const parsed = parseAmount(TARGET_CHAIN_ID, amount)
      if (!parsed.isPositive()) {
        setError('Enter an amount greater than 0.')
        return
      }
      persist([{ id: newRequestId(), amount: parsed.toString(), memo: memo.trim(), createdAt: Date.now() }, ...requests])
      setAmount('')
      setMemo('')
      setError(undefined)
    } catch (caught) {
      setError(
        caught instanceof AmountError && caught.code === 'TOO_MANY_FRACTION_DIGITS'
          ? 'USDC supports up to 6 decimal places.'
          : 'Enter a valid amount.',
      )
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 md:grid-cols-[1fr_1.2fr] md:items-start">
      <section className="card rounded-3xl p-6" aria-label="New payment request">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <Store className="size-5" />
          </div>
          <div>
            <h1 className="display text-xl font-bold">Merchant gateway</h1>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              Get paid in USDC on {NETWORK_NAME}
            </p>
          </div>
        </div>

        <p className="inner mt-5 rounded-2xl p-3 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
          Payments go straight to your connected wallet <span className="mono font-semibold">{shortAddress(merchant)}</span>. Duopay never holds funds.
        </p>

        <form onSubmit={create} className="mt-5">
          <label className="block text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }} htmlFor="req-amount">
            Amount
          </label>
          <div className="field inner mt-2 flex items-center gap-3 rounded-2xl px-4">
            <input
              id="req-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                const next = event.target.value.replace(/,/g, '.')
                if (next === '' || /^\d*\.?\d*$/.test(next)) setAmount(next)
              }}
              placeholder="0.00"
              autoComplete="off"
              className="display w-full min-w-0 bg-transparent py-3 text-3xl font-bold tabular-nums outline-none"
            />
            <div className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
              <TokenUSDC variant="branded" size={20} /> USDC
            </div>
          </div>

          <label className="mt-4 block text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }} htmlFor="req-memo">
            Description (optional)
          </label>
          <div className="field inner mt-2 rounded-2xl px-4">
            <input
              id="req-memo"
              value={memo}
              maxLength={MEMO_MAX}
              onChange={(event) => setMemo(event.target.value)}
              placeholder="Order #1042, coffee, invoice…"
              autoComplete="off"
              className="w-full bg-transparent py-3 text-sm outline-none"
            />
          </div>

          {error && (
            <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary mt-5 w-full" disabled={!amount}>
            <Plus className="size-4" /> Create payment link
          </button>
        </form>
      </section>

      <section className="card rounded-3xl p-5 sm:p-6" aria-label="Payment requests">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="display text-lg font-semibold">Payment requests</h2>
          <button className="icon-btn !size-9" onClick={() => void history.refetch()} disabled={history.isFetching} aria-label="Refresh payment status">
            <RefreshCw className={`size-3.5 ${history.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <p className="mb-4 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
          {requests.length > 0 ? `${paidCount} of ${requests.length} paid. ` : ''}
          A request shows as paid when a verified incoming transfer of the exact amount arrives after it was created. Only your latest transfers are checked.
        </p>
        {history.isError && (
          <p className="mb-3 text-xs" style={{ color: 'var(--danger)' }} role="alert">
            Payment status is unavailable right now. Requests may show as awaiting even if paid. Tap refresh to retry.
          </p>
        )}
        {requests.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
            No payment requests yet. Create one to get a link and QR code to share with your customer.
          </p>
        ) : (
          <ul className="space-y-3">
            {requests.map((request) => (
              <RequestCard
                key={request.id}
                merchant={merchant}
                request={request}
                paidBy={matches.get(request.id)}
                onRemove={(id) => persist(requests.filter((entry) => entry.id !== id))}
              />
            ))}
          </ul>
        )}
      </section>
      <WebhooksSection merchant={merchant} />
    </div>
  )
}

export function MerchantPanel() {
  const { address } = useNetworkStatus()
  if (!address) return <ConnectPrompt message="Connect the wallet that should receive payments to create payment links." />
  return <Merchant key={address} merchant={address} />
}
