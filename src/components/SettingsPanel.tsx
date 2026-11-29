import { useState, type ReactNode } from 'react'
import { useAccount, useDisconnect } from 'wagmi'
import { toast } from 'sonner'
import { ExternalLink, LogOut, Moon, Sun, Trash2 } from 'lucide-react'
import { ConnectPrompt } from './ConnectPrompt'
import { hasWalletConnect } from '@/config'
import { setTheme, useTheme } from '@/lib/theme'
import { addressUrl, EXPLORER_BASE, IS_TESTNET, NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { shortAddress } from '@/lib/format'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card rounded-3xl p-5 sm:p-6">
      <h2 className="display mb-4 text-lg font-semibold">{title}</h2>
      <div className="grid gap-3">{children}</div>
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className="text-sm" style={{ color: 'var(--muted)' }}>
        {label}
      </span>
      <span className="min-w-0 text-sm font-medium sm:text-right">{children}</span>
    </div>
  )
}

/** Storage keys this app writes for the connected wallet. They only ever hold public data. */
const LOCAL_PREFIXES = ['duopay-merchant-requests:', 'duopay-invoices:']

function clearLocalData(): number {
  let removed = 0
  try {
    for (const key of Object.keys(localStorage)) {
      if (LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        localStorage.removeItem(key)
        removed += 1
      }
    }
  } catch {
    // storage unavailable
  }
  return removed
}

export function SettingsPanel() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const { isWrongChain, isSwitching, switchToTarget } = useNetworkStatus()
  const [theme] = useTheme()
  const [confirmClear, setConfirmClear] = useState(false)

  const clear = () => {
    const removed = clearLocalData()
    setConfirmClear(false)
    toast.success(removed > 0 ? 'Saved invoices and payment requests were removed from this browser.' : 'There was nothing saved in this browser.')
  }

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <h1 className="display text-2xl font-bold sm:text-3xl">Settings</h1>

      <Section title="Appearance">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Theme">
          {(['light', 'dark'] as const).map((option) => (
            <button
              key={option}
              role="radio"
              aria-checked={theme === option}
              className={`btn ${theme === option ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setTheme(option)}
            >
              {option === 'light' ? <Sun className="size-4" /> : <Moon className="size-4" />}
              {option === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Wallet">
        {isConnected && address ? (
          <>
            <Row label="Address">
              <span className="mono break-all text-xs sm:text-sm">{address}</span>
            </Row>
            <Row label="Network status">{isWrongChain ? 'Wrong network' : `Connected to ${NETWORK_NAME}`}</Row>
            <div className="flex flex-col gap-2 sm:flex-row">
              {isWrongChain && (
                <button className="btn btn-primary" onClick={() => void switchToTarget()} disabled={isSwitching}>
                  Switch to {NETWORK_NAME}
                </button>
              )}
              <button className="btn btn-ghost" onClick={() => disconnect()}>
                <LogOut className="size-4" /> Disconnect {shortAddress(address)}
              </button>
            </div>
          </>
        ) : (
          <ConnectPrompt message="Connect a wallet to see its details here." />
        )}
        <Row label="WalletConnect">{hasWalletConnect ? 'Enabled' : 'Not configured (browser wallets only)'}</Row>
      </Section>

      <Section title="Network">
        <Row label="Network">
          {NETWORK_NAME}
          {IS_TESTNET ? ' (testnet, no real funds)' : ''}
        </Row>
        <Row label="Chain ID">{TARGET_CHAIN_ID}</Row>
        <Row label="USDC contract">
          <a className="mono inline-flex min-h-11 max-w-full items-center gap-1 break-all text-xs underline lg:min-h-0 sm:text-sm" href={addressUrl(USDC_ADDRESS)} target="_blank" rel="noopener noreferrer">
            {shortAddress(USDC_ADDRESS)} <ExternalLink className="size-3 shrink-0" />
          </a>
        </Row>
        <Row label="Explorer">
          <a className="inline-flex min-h-11 items-center gap-1 underline lg:min-h-0" href={EXPLORER_BASE} target="_blank" rel="noopener noreferrer">
            {EXPLORER_BASE.replace('https://', '')} <ExternalLink className="size-3 shrink-0" />
          </a>
        </Row>
      </Section>

      <Section title="Saved in this browser">
        <p className="text-sm text-pretty" style={{ color: 'var(--muted)' }}>
          Invoices and merchant payment requests are stored only in this browser. Clearing them does not touch your wallet, your funds or anything on the blockchain.
        </p>
        {confirmClear ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="btn btn-primary" onClick={clear}>
              <Trash2 className="size-4" /> Yes, remove them
            </button>
            <button className="btn btn-ghost" onClick={() => setConfirmClear(false)}>
              Keep them
            </button>
          </div>
        ) : (
          <button className="btn btn-ghost self-start" onClick={() => setConfirmClear(true)}>
            <Trash2 className="size-4" /> Remove saved invoices and requests
          </button>
        )}
      </Section>
    </div>
  )
}
