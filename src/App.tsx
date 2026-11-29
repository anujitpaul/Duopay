import { Suspense, lazy, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Header, type View } from '@/components/Header'
import { NetworkBanner } from '@/components/NetworkBanner'
import { BalanceCard } from '@/components/BalanceCard'
import { HistoryList, RefreshHistory } from '@/components/HistoryList'
import { SendPanel } from '@/components/SendPanel'
import { ReceivePanel } from '@/components/ReceivePanel'
import { AssistantPanel } from '@/components/AssistantPanel'
import { MerchantPanel } from '@/components/MerchantPanel'
import { SplitterPanel } from '@/components/SplitterPanel'
import { MarketplacePanel } from '@/components/MarketplacePanel'
import { InvoicesPanel } from '@/components/InvoicesPanel'

// The bridge SDK is large, so it only loads when the Bridge tab is opened.
const BridgePanel = lazy(() => import('@/components/BridgePanel'))
const SwapPanel = lazy(() => import('@/components/SwapPanel'))
import { DashboardStats } from '@/components/DashboardStats'
import { AttentionCard } from '@/components/AttentionCard'
import { CheckoutPanel, InvalidCheckout } from '@/components/CheckoutPanel'
import { parseCheckout, type CheckoutParse } from '@/lib/merchant'
import type { SendDraft } from '@/lib/assistant'
import { NETWORK_NAME } from '@/lib/network'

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
        <AttentionCard onNavigate={onNavigate} />
      </div>
      <div className="grid gap-4">
      <DashboardStats />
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
  const [draft, setDraft] = useState<SendDraft>()
  // A payment link opens straight into checkout.
  const [checkout, setCheckout] = useState<CheckoutParse>(() => parseCheckout(window.location.search))
  // Normal navigation clears any assistant draft so a later visit to Send starts empty.
  const go = (next: View) => {
    if (checkout.state !== 'none') {
      window.history.replaceState(null, '', window.location.pathname)
      setCheckout({ state: 'none' })
    }
    setDraft(undefined)
    setView(next)
  }

  return (
    <div className="min-h-dvh pb-24">
      <Header view={view} onChange={go} />
      {view !== 'bridge' && <NetworkBanner />}
      <main className="mx-auto mt-6 w-full max-w-5xl px-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={checkout.state === 'none' ? view : 'checkout'}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {checkout.state === 'ok' && <CheckoutPanel checkout={checkout.checkout} onLeave={() => go('home')} />}
            {checkout.state === 'invalid' && <InvalidCheckout reason={checkout.reason} onLeave={() => go('home')} />}
            {checkout.state === 'none' && view === 'home' && <Home onNavigate={go} />}
            {checkout.state === 'none' && view === 'send' && <SendPanel key={draft?.id ?? 'manual'} draft={draft} />}
            {checkout.state === 'none' && view === 'receive' && <ReceivePanel />}
            {checkout.state === 'none' && view === 'history' && <History />}
            {checkout.state === 'none' && view === 'assistant' && (
              <AssistantPanel onNavigate={setView} onDraft={(next) => setDraft({ ...next, id: Date.now() })} />
            )}
            {checkout.state === 'none' && view === 'merchant' && <MerchantPanel />}
            {checkout.state === 'none' && view === 'splitter' && <SplitterPanel />}
            {checkout.state === 'none' && view === 'marketplace' && <MarketplacePanel />}
            {checkout.state === 'none' && view === 'invoices' && <InvoicesPanel />}
            {checkout.state === 'none' && view === 'swap' && (
              <Suspense fallback={<div className="skeleton mx-auto h-96 w-full max-w-md !rounded-3xl" aria-busy="true" />}>
                <SwapPanel />
              </Suspense>
            )}
            {checkout.state === 'none' && view === 'bridge' && (
              <Suspense fallback={<div className="skeleton mx-auto h-96 w-full max-w-md !rounded-3xl" aria-busy="true" />}>
                <BridgePanel />
              </Suspense>
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  )
}
