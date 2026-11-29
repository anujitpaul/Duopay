import { useMemo, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowUpRight, Repeat } from 'lucide-react'
import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { useHistory } from '@/hooks/useHistory'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { computeStats } from '@/lib/stats'
import { TARGET_CHAIN_ID, addressUrl } from '@/lib/network'
import { shortAddress, withGrouping } from '@/lib/format'

const usdc = (raw: bigint) => withGrouping(Amount.fromRaw(raw, usdcDecimalsFor(TARGET_CHAIN_ID)).toFixed(2))
const asNumber = (raw: bigint) => Number(raw) / 10 ** usdcDecimalsFor(TARGET_CHAIN_ID)

function Tile({ label, value, sub, icon, tone }: { label: string; value: string; sub: string; icon: ReactNode; tone: 'success' | 'ink' | 'muted' }) {
  return (
    <div className="card rounded-3xl p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
        <span style={{ color: tone === 'success' ? 'var(--success)' : 'var(--ink)' }}>{icon}</span>
        {label}
      </div>
      <p className="display mt-2 text-2xl font-bold tabular-nums" style={{ color: tone === 'success' ? 'var(--success)' : 'var(--ink)' }}>
        {value}
      </p>
      <p className="mt-0.5 text-xs" style={{ color: 'var(--subtle)' }}>
        {sub}
      </p>
    </div>
  )
}

export function DashboardStats() {
  const { isConnected } = useNetworkStatus()
  const history = useHistory()
  const stats = useMemo(() => computeStats(history.data ?? []), [history.data])

  if (!isConnected) return null

  if (history.isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3" aria-busy="true">
        <div className="skeleton h-24 !rounded-3xl" />
        <div className="skeleton h-24 !rounded-3xl" />
        <div className="skeleton col-span-2 h-44 !rounded-3xl" />
      </div>
    )
  }
  if (history.isError || !history.data) return null

  const net = stats.receivedRaw - stats.sentRaw
  const max = Math.max(1, ...stats.days.flatMap((day) => [asNumber(day.received), asNumber(day.sent)]))
  const since = stats.oldest ? new Date(stats.oldest).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined
  const scope = since ? `latest ${history.data.length} transfers, since ${since}` : 'no transfers yet'

  return (
    <section aria-label="Activity overview" className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Tile label="Received" value={`+${usdc(stats.receivedRaw)}`} sub={`${stats.receivedCount} transfers`} icon={<ArrowDownLeft className="size-4" />} tone="success" />
        <Tile label="Sent" value={stats.sentRaw > 0n ? `−${usdc(stats.sentRaw)}` : usdc(stats.sentRaw)} sub={`${stats.sentCount} transfers`} icon={<ArrowUpRight className="size-4" />} tone="ink" />
      </div>

      <div className="card rounded-3xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="display text-lg font-semibold">Last 7 days</h2>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              Net {net >= 0n ? '+' : '−'}
              {usdc(net >= 0n ? net : -net)} USDC · {scope}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: 'var(--success)' }} /> In
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: 'var(--accent)' }} /> Out
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-2" role="img" aria-label={`Daily received and sent USDC for the last 7 days. ${stats.days.map((d) => `${d.label}: in ${usdc(d.received)}, out ${usdc(d.sent)}`).join('; ')}`}>
          {stats.days.map((day) => {
            const inH = (asNumber(day.received) / max) * 100
            const outH = (asNumber(day.sent) / max) * 100
            return (
              <div key={day.key} className="flex flex-col items-center gap-1.5">
                <div className="flex h-28 w-full items-end justify-center gap-1">
                  <div className="w-1/2 max-w-3 rounded-t-md" style={{ height: `${Math.max(day.received > 0n ? 4 : 0, inH)}%`, background: 'var(--success)', transition: 'height 0.4s ease' }} title={`In ${usdc(day.received)} USDC`} />
                  <div className="w-1/2 max-w-3 rounded-t-md" style={{ height: `${Math.max(day.sent > 0n ? 4 : 0, outH)}%`, background: 'var(--accent)', transition: 'height 0.4s ease' }} title={`Out ${usdc(day.sent)} USDC`} />
                </div>
                <span className="text-[11px]" style={{ color: 'var(--subtle)' }}>
                  {day.label}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {stats.topCounterparty && (
        <div className="card flex items-center gap-3 rounded-3xl p-4 text-sm">
          <Repeat className="size-4 shrink-0" style={{ color: 'var(--muted)' }} />
          <p className="text-pretty">
            Most frequent counterparty:{' '}
            <a href={addressUrl(stats.topCounterparty.address)} target="_blank" rel="noopener noreferrer" className="mono font-semibold">
              {shortAddress(stats.topCounterparty.address)}
            </a>{' '}
            ({stats.topCounterparty.count} transfers)
          </p>
        </div>
      )}
    </section>
  )
}
