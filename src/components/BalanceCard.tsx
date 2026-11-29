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
    <section className="card rounded-3xl p-6 sm:p-8" aria-label="USDC balance">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TokenUSDC variant="branded" size={22} />
          <span className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
            Total balance
          </span>
        </div>
        {isConnected && (
          <button className="icon-btn !size-9" onClick={() => void refetch()} aria-label="Refresh balance">
            <RefreshCw className="size-3.5" />
          </button>
        )}
      </div>

      <div className="mt-5 flex items-baseline gap-2">
        {isConnected && isLoading ? (
          <div className="skeleton h-12 w-48" />
        ) : (
          <span className="display text-5xl font-bold tabular-nums sm:text-6xl" style={{ color: 'var(--ink)' }}>
            {isConnected && amount ? withGrouping(amount.toFixed(2)) : '—'}
          </span>
        )}
        <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>
          USDC
        </span>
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
            <button className="btn btn-primary" onClick={() => onNavigate('send')}>
              <ArrowUpRight className="size-4" /> Send USDC
            </button>
            <button className="btn btn-ghost" onClick={() => onNavigate('receive')}>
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
