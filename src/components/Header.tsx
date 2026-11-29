import { ConnectKitButton } from 'connectkit'
import { useDisconnect } from 'wagmi'
import { LogOut, Moon, Sun, Wallet } from 'lucide-react'
import { Logo } from './Logo'
import { useTheme } from '@/lib/theme'
import { NETWORK_NAME } from '@/lib/network'
import { shortAddress } from '@/lib/format'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

export type View = 'home' | 'send' | 'receive' | 'history' | 'assistant' | 'merchant' | 'splitter' | 'marketplace' | 'bridge' | 'swap' | 'invoices'

const TABS: { id: View; label: string }[] = [
  { id: 'home', label: 'Dashboard' },
  { id: 'send', label: 'Send' },
  { id: 'receive', label: 'Receive' },
  { id: 'history', label: 'History' },
  { id: 'assistant', label: 'Assistant' },
  { id: 'merchant', label: 'Merchant' },
  { id: 'splitter', label: 'Splitter' },
  { id: 'marketplace', label: 'Marketplace' },
  { id: 'bridge', label: 'Bridge' },
  { id: 'swap', label: 'Swap' },
  { id: 'invoices', label: 'Invoices' },
]

export function NetworkPill() {
  const { isConnected, isWrongChain } = useNetworkStatus()
  const tone = isWrongChain ? 'warn' : isConnected ? 'success' : 'subtle'
  const label = isWrongChain ? 'Wrong network' : NETWORK_NAME
  return (
    <div
      className="inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-xs font-semibold"
      style={{
        background: tone === 'warn' ? 'var(--warn-bg)' : tone === 'success' ? 'var(--success-bg)' : 'var(--surface-muted)',
        color: tone === 'warn' ? 'var(--warn)' : tone === 'success' ? 'var(--success)' : 'var(--muted)',
      }}
      role="status"
    >
      <span className="size-2 rounded-full" style={{ background: 'currentColor' }} />
      {label}
    </div>
  )
}

function ThemeToggle() {
  const [theme, toggle] = useTheme()
  return (
    <button className="icon-btn" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  )
}

function WalletButton() {
  const { disconnect } = useDisconnect()
  return (
    <ConnectKitButton.Custom>
      {({ isConnected, isConnecting, show, address }) =>
        isConnected && address ? (
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost mono !px-3.5 text-xs" onClick={show} aria-label="Wallet details">
              <span className="size-2 rounded-full" style={{ background: 'var(--success)' }} />
              {shortAddress(address)}
            </button>
            <button className="icon-btn" onClick={() => disconnect()} aria-label="Disconnect wallet">
              <LogOut className="size-4" />
            </button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={show} disabled={isConnecting}>
            <Wallet className="size-4" />
            {isConnecting ? 'Connecting…' : 'Connect wallet'}
          </button>
        )
      }
    </ConnectKitButton.Custom>
  )
}

function Tabs({ view, onChange, className = '' }: { view: View; onChange: (v: View) => void; className?: string }) {
  return (
    <nav className={`card overflow-x-auto rounded-full p-1 ${className}`} aria-label="Primary">
      <div className="flex min-w-max items-center justify-between gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className="tab min-w-max flex-1 !px-3 text-[13px] lg:flex-none lg:!px-4 lg:text-sm"
            aria-current={view === tab.id ? 'page' : undefined}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </nav>
  )
}

export function Header({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <header className="mx-auto w-full max-w-5xl px-4 pt-5">
      <div className="flex items-center justify-between gap-3">
        <button onClick={() => onChange('home')} aria-label="Duopay home" className="rounded-xl">
          <Logo />
        </button>
        <Tabs view={view} onChange={onChange} className="hidden lg:block" />
        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <NetworkPill />
          </div>
          <ThemeToggle />
          <WalletButton />
        </div>
      </div>
      <Tabs view={view} onChange={onChange} className="mt-4 lg:hidden" />
      <div className="mt-3 sm:hidden">
        <NetworkPill />
      </div>
    </header>
  )
}
