import { ConnectKitButton } from 'connectkit'
import { useDisconnect } from 'wagmi'
import { LogOut, Moon, Sun, Wallet } from 'lucide-react'
import { useTheme } from '@/lib/theme'
import { NETWORK_NAME } from '@/lib/network'
import { shortAddress } from '@/lib/format'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

export type { View } from '@/lib/nav'

export function NetworkPill({ className = '' }: { className?: string }) {
  const { isConnected, isWrongChain } = useNetworkStatus()
  const tone = isWrongChain ? 'warn' : isConnected ? 'success' : 'subtle'
  const label = isWrongChain ? 'Wrong network' : NETWORK_NAME
  return (
    <div
      className={`inline-flex min-h-9 max-w-full items-center gap-2 rounded-full px-3 text-xs font-semibold ${className}`}
      style={{
        background: tone === 'warn' ? 'var(--warn-bg)' : tone === 'success' ? 'var(--success-bg)' : 'var(--surface-muted)',
        color: tone === 'warn' ? 'var(--warn)' : tone === 'success' ? 'var(--success)' : 'var(--muted)',
      }}
      role="status"
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: 'currentColor' }} />
      <span className="truncate">{label}</span>
    </div>
  )
}

export function ThemeToggle() {
  const [theme, toggle] = useTheme()
  return (
    <button className="icon-btn" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  )
}

/** The connect button. `compact` keeps it small enough for a 320px top bar. */
export function WalletButton({ compact = false }: { compact?: boolean }) {
  const { disconnect } = useDisconnect()
  return (
    <ConnectKitButton.Custom>
      {({ isConnected, isConnecting, show, address }) =>
        isConnected && address ? (
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost mono !min-h-11 !gap-1.5 !px-3 text-xs" onClick={show} aria-label="Wallet details">
              <span className="size-2 shrink-0 rounded-full" style={{ background: 'var(--success)' }} />
              {shortAddress(address)}
            </button>
            {!compact && (
              <button className="icon-btn" onClick={() => disconnect()} aria-label="Disconnect wallet">
                <LogOut className="size-4" />
              </button>
            )}
          </div>
        ) : (
          <button className="btn btn-primary !px-4" onClick={show} disabled={isConnecting}>
            <Wallet className="size-4 shrink-0" />
            {isConnecting ? 'Connecting…' : compact ? 'Connect' : 'Connect wallet'}
          </button>
        )
      }
    </ConnectKitButton.Custom>
  )
}
