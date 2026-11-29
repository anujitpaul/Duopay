import { Suspense, lazy, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { View } from '@/lib/nav'
import { AppShell } from '@/components/AppShell'
import { NetworkBanner } from '@/components/NetworkBanner'
import { BalanceCard } from '@/components/BalanceCard'
import { HistoryList, RefreshHistory } from '@/components/HistoryList'
import { SendPanel } from '@/components/SendPanel'
import { ReceivePanel } from '@/components/ReceivePanel'
import { DashboardStats } from '@/components/DashboardStats'
import { AttentionCard } from '@/components/AttentionCard'
import { CheckoutPanel, InvalidCheckout } from '@/components/CheckoutPanel'
import { parseCheckout, type CheckoutParse } from '@/lib/merchant'
import type { SendDraft } from '@/lib/assistant'
import { NETWORK_NAME } from '@/lib/network'

// Heavy screens download only when they are opened.
const AssistantPanel = lazy(() => import('@/components/AssistantPanel').then((m) => ({ default: m.AssistantPanel })))
const MerchantPanel = lazy(() => import('@/components/MerchantPanel').then((m) => ({ default: m.MerchantPanel })))
const SplitterPanel = lazy(() => import('@/components/SplitterPanel').then((m) => ({ default: m.SplitterPanel })))
const MarketplacePanel = lazy(() => import('@/components/MarketplacePanel').then((m) => ({ default: m.MarketplacePanel })))
const InvoicesPanel = lazy(() => import('@/components/InvoicesPanel').then((m) => ({ default: m.InvoicesPanel })))
const SettingsPanel = lazy(() => import('@/components/SettingsPanel').then((m) => ({ default: m.SettingsPanel })))
// The bridge and swap SDK is large, so it only loads when those screens are opened.
const BridgePanel = lazy(() => import('@/components/BridgePanel'))
const SwapPanel = lazy(() => import('@/components/SwapPanel'))

function PageFallback() {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-48" />
      <div className="skeleton h-72 w-full !rounded-3xl" />
    </div>
  )
}

function Home({ onNavigate }: { onNavigate: (v: View) => void }) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-start xl:gap-6">
      <div className="grid min-w-0 gap-4 xl:sticky xl:top-[88px]">
        <div>
          <p className="display text-3xl font-bold text-balance sm:text-4xl">Send. Receive. Simple.</p>
          <p className="mt-2 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
            Move USDC on {NETWORK_NAME} in a few taps.
          </p>
        </div>
        <div className="grid min-w-0 gap-4 md:grid-cols-2 md:items-start xl:grid-cols-1">
          <BalanceCard onNavigate={onNavigate} />
          <AttentionCard onNavigate={onNavigate} />
        </div>
      </div>
      <div className="grid min-w-0 gap-4">
        <DashboardStats />
        <section className="card rounded-3xl p-4 sm:p-6" aria-label="Recent transactions">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="display text-lg font-semibold">Recent activity</h2>
            <div className="flex items-center gap-2">
              <RefreshHistory />
              <button className="min-h-11 px-1 text-sm font-semibold" style={{ color: 'var(--accent-hover)' }} onClick={() => onNavigate('history')}>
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
    <section className="card mx-auto w-full max-w-3xl rounded-3xl p-4 sm:p-6" aria-label="Transaction history">
      <div className="mb-4 flex items-center justify-between gap-2">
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
    window.scrollTo({ top: 0 })
  }

  const inApp = checkout.state === 'none'

  return (
    <AppShell view={view} onChange={go}>
      {view !== 'bridge' && <NetworkBanner />}
      <main className="mt-4 min-w-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={inApp ? view : 'checkout'}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <Suspense fallback={<PageFallback />}>
              {checkout.state === 'ok' && <CheckoutPanel checkout={checkout.checkout} onLeave={() => go('home')} />}
              {checkout.state === 'invalid' && <InvalidCheckout reason={checkout.reason} onLeave={() => go('home')} />}
              {inApp && view === 'home' && <Home onNavigate={go} />}
              {inApp && view === 'send' && <SendPanel key={draft?.id ?? 'manual'} draft={draft} />}
              {inApp && view === 'receive' && <ReceivePanel />}
              {inApp && view === 'history' && <History />}
              {inApp && view === 'assistant' && (
                <AssistantPanel onNavigate={setView} onDraft={(next) => setDraft({ ...next, id: Date.now() })} />
              )}
              {inApp && view === 'merchant' && <MerchantPanel />}
              {inApp && view === 'splitter' && <SplitterPanel />}
              {inApp && view === 'marketplace' && <MarketplacePanel />}
              {inApp && view === 'invoices' && <InvoicesPanel />}
              {inApp && view === 'swap' && <SwapPanel />}
              {inApp && view === 'bridge' && <BridgePanel />}
              {inApp && view === 'settings' && <SettingsPanel />}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
    </AppShell>
  )
}
