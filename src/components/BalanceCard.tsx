import { ArrowDownLeft, ArrowUpRight, RefreshCw } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { ConnectKitButton } from 'connectkit'
import { useUsdcBalance } from '@/hooks/useUsdcBalance'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { NETWORK_NAME } from '@/lib/network'
import { withGrouping } from '@/lib/format'
import type { View } from './Header'

export function BalanceCard({ onNavigate }: { onNavigate: (v: View) => void }) {
  const { isConnected, isWrongChain } = useNetworkStatus()
  const { amount, isLoading, isError, refetch } = useUsdcBalance()

  return (
    <section className="card min-w-0 rounded-3xl p-5 sm:p-8" aria-label="USDC balance">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TokenUSDC variant="branded" size={22} />
          <span className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
            Total balance
          </span>
        </div>
        {isConnected && (
          <button className="icon-btn" onClick={() => void refetch()} aria-label="Refresh balance">
            <RefreshCw className="size-3.5" />
          </button>
        )}
      </div>

      <div className="cq mt-5 min-w-0">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        {isConnected && isLoading ? (
          <div className="skeleton h-12 w-48" />
        ) : (
          <span className="display balance-figure min-w-0 max-w-full break-all font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {isConnected && amount ? withGrouping(amount.toFixed(2)) : '—'}
          </span>
        )}
        <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>
          USDC
        </span>
        </div>
      </div>

      <p className="mt-2 min-h-5 text-sm" style={{ color: isError ? 'var(--danger)' : 'var(--muted)' }}>
        {!isConnected
          ? 'Connect a wallet to see your balance.'
          : isError
            ? 'Could not load your balance. Tap refresh to retry.'
            : isWrongChain
              ? `Balance shown for ${NETWORK_NAME}. Your wallet is on another network.`
              : `On ${NETWORK_NAME}`}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {isConnected ? (
          <>
            <button className="btn btn-primary whitespace-nowrap !px-3" onClick={() => onNavigate('send')}>
              <ArrowUpRight className="size-4" /> Send USDC
            </button>
            <button className="btn btn-ghost whitespace-nowrap !px-3" onClick={() => onNavigate('receive')}>
              <ArrowDownLeft className="size-4" /> Receive USDC
            </button>
          </>
        ) : (
          <ConnectKitButton.Custom>
            {({ show }) => (
              <button className="btn btn-primary col-span-2" onClick={show}>
                Connect wallet to get started
              </button>
            )}
          </ConnectKitButton.Custom>
        )}
      </div>
    </section>
  )
}
