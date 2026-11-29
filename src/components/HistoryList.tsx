import { ArrowDownLeft, ArrowUpRight, CheckCircle2, ExternalLink, RefreshCw } from 'lucide-react'
import { useHistory, type HistoryItem, HistoryError } from '@/hooks/useHistory'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { addressUrl, txUrl } from '@/lib/network'
import { formatDateTime, shortAddress, shortHash, withGrouping } from '@/lib/format'

function Row({ item }: { item: HistoryItem }) {
  const received = item.type === 'received'
  return (
    <li className="inner rounded-2xl p-4">
      <div className="flex items-center gap-3">
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-full"
          style={{ background: received ? 'var(--success-bg)' : 'var(--surface-strong)', color: received ? 'var(--success)' : 'var(--ink)' }}
        >
          {received ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">{received ? 'Received' : 'Sent'}</span>
            <span className="display text-base font-semibold tabular-nums" style={{ color: received ? 'var(--success)' : 'var(--ink)' }}>
              {received ? '+' : '−'}
              {withGrouping(item.amount.toString())} USDC
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-3 text-xs" style={{ color: 'var(--muted)' }}>
            <a
              href={addressUrl(item.counterparty)}
              target="_blank"
              rel="noopener noreferrer"
              className="mono -my-2.5 inline-flex min-h-11 items-center underline-offset-2 hover:underline"
              title={item.counterparty}
            >
              {received ? 'From' : 'To'} {shortAddress(item.counterparty)}
            </a>
            <time dateTime={item.timestamp}>{formatDateTime(item.timestamp)}</time>
          </div>
        </div>
      </div>
      <div
        className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"
        style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
      >
        <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--success)' }}>
          <CheckCircle2 className="size-3.5" /> Confirmed
        </span>
        <span className="mono" title={item.hash}>
          {shortHash(item.hash)}
        </span>
        <a
          href={txUrl(item.hash)}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-2.5 inline-flex min-h-11 items-center gap-1 font-semibold"
          style={{ color: 'var(--accent-hover)' }}
        >
          View on Arc Explorer <ExternalLink className="size-3" />
        </a>
      </div>
    </li>
  )
}

export function HistoryList({ limit, empty }: { limit?: number; empty?: string }) {
  const { isConnected } = useNetworkStatus()
  const query = useHistory()

  if (!isConnected) {
    return (
      <p className="py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
        Connect your wallet to see your USDC activity.
      </p>
    )
  }

  if (query.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((n) => (
          <div key={n} className="skeleton h-[104px] w-full !rounded-2xl" />
        ))}
      </div>
    )
  }

  if (query.isError) {
    const error = query.error
    const message = error instanceof HistoryError ? error.message : 'Could not load your history.'
    return (
      <div className="py-8 text-center">
        <p className="text-sm" style={{ color: 'var(--danger)' }}>
          {message}
        </p>
        <button className="btn btn-ghost mt-4" onClick={() => void query.refetch()}>
          <RefreshCw className="size-4" /> Try again
        </button>
      </div>
    )
  }

  const items = (query.data ?? []).slice(0, limit)
  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-pretty" style={{ color: 'var(--muted)' }}>
        {empty ?? 'No USDC transfers found for this wallet yet.'}
      </p>
    )
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <Row key={item.key} item={item} />
      ))}
    </ul>
  )
}

export function RefreshHistory() {
  const { isConnected } = useNetworkStatus()
  const query = useHistory()
  if (!isConnected) return null
  return (
    <button className="icon-btn" onClick={() => void query.refetch()} aria-label="Refresh history" disabled={query.isFetching}>
      <RefreshCw className={`size-3.5 ${query.isFetching ? 'animate-spin' : ''}`} />
    </button>
  )
}
