import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Header, type View } from '@/components/Header'
import { NetworkBanner } from '@/components/NetworkBanner'
import { BalanceCard } from '@/components/BalanceCard'
import { HistoryList, RefreshHistory } from '@/components/HistoryList'
import { SendPanel } from '@/components/SendPanel'
import { ReceivePanel } from '@/components/ReceivePanel'
import { IS_TESTNET, NETWORK_NAME } from '@/lib/network'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

function Home({ onNavigate }: { onNavigate: (v: View) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 md:items-start">
      <div className="grid gap-4">
        <div>
          <p className="display text-3xl font-bold text-balance sm:text-4xl">Send. Receive. Simple.</p>
          <p className="mt-2 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
            Move USDC on {NETWORK_NAME} in a few taps.
          </p>
        </div>
        <BalanceCard onNavigate={onNavigate} />
      </div>
      <section className="card rounded-3xl p-5 sm:p-6" aria-label="Recent transactions">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="display text-lg font-semibold">Recent activity</h2>
          <div className="flex items-center gap-2">
            <RefreshHistory />
            <button className="text-sm font-semibold" style={{ color: 'var(--accent-hover)' }} onClick={() => onNavigate('history')}>
              View all
            </button>
          </div>
        </div>
        <HistoryList limit={4} />
      </section>
    </div>
  )
}

function History() {
  return (
    <section className="card mx-auto w-full max-w-2xl rounded-3xl p-5 sm:p-6" aria-label="Transaction history">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="display text-2xl font-bold">History</h1>
        <RefreshHistory />
      </div>
      <p className="mb-4 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
        Only USDC transfers that were found in the Arc explorer index and then matched to a successful receipt on the network are shown.
      </p>
      <HistoryList />
    </section>
  )
}

export default function App() {
  const [view, setView] = useState<View>('home')
  const { isConnected } = useNetworkStatus()

  return (
    <div className="min-h-dvh pb-24">
      <Header view={view} onChange={setView} />
      <NetworkBanner />
      {IS_TESTNET && (
        <div className="mx-auto mt-4 w-full max-w-5xl px-4">
          <p className="rounded-xl px-4 py-2 text-xs font-medium" style={{ background: 'var(--surface-muted)', color: 'var(--muted)' }}>
            You are on {NETWORK_NAME}. Test USDC has no real value.{' '}
            {isConnected && (
              <a href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                Get test USDC
              </a>
            )}
          </p>
        </div>
      )}
      <main className="mx-auto mt-6 w-full max-w-5xl px-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {view === 'home' && <Home onNavigate={setView} />}
            {view === 'send' && <SendPanel />}
            {view === 'receive' && <ReceivePanel />}
            {view === 'history' && <History />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  )
}
