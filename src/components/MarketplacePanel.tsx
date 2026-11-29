import type { ReactNode } from 'react'
import { useState } from 'react'
import { useAccount } from 'wagmi'
import { Loader2, Rocket, Store } from 'lucide-react'
import { ESCROW_ADDRESS } from '@/lib/escrow'
import { escrowAbi } from '@/lib/escrowAbi'
import { TARGET_CHAIN_ID, NETWORK_NAME, addressUrl } from '@/lib/network'
import { shortAddress, withGrouping } from '@/lib/format'
import { useCredit, useEscrowTx, useListings, useMyOrders } from '@/hooks/useEscrow'
import { ConnectPrompt } from './ConnectPrompt'
import { CreateListing } from './CreateListing'
import { ListingCard, usdc } from './ListingCard'
import { OrderCard } from './OrderCard'

type Tab = 'browse' | 'sell' | 'orders'
const TABS: { id: Tab; label: string }[] = [
  { id: 'browse', label: 'Browse' },
  { id: 'sell', label: 'Sell' },
  { id: 'orders', label: 'My orders' },
]

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="card rounded-3xl p-8 text-center text-sm text-pretty" style={{ color: 'var(--muted)' }}>
      {children}
    </p>
  )
}

function CreditBanner() {
  const credit = useCredit()
  const tx = useEscrowTx()
  if (!credit.data || credit.data === 0n) return null
  return (
    <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-sm">
      <p className="text-pretty">
        <strong>{withGrouping(usdc(credit.data).toString())} USDC</strong> could not be sent to your wallet automatically and is waiting for you.
      </p>
      <button
        className="btn btn-primary !min-h-10 text-xs"
        disabled={tx.busy !== undefined}
        onClick={() =>
          void tx.run('credit', 'Withdraw', () =>
            tx.write({ address: ESCROW_ADDRESS as `0x${string}`, abi: escrowAbi, functionName: 'claimCredit', chainId: TARGET_CHAIN_ID }),
          )
        }
      >
        {tx.busy === 'credit' ? <Loader2 className="size-4 animate-spin" /> : null} Withdraw
      </button>
    </div>
  )
}

function MyListings() {
  const { address } = useAccount()
  const { listings } = useListings()
  const tx = useEscrowTx()
  const mine = listings.filter((listing) => listing.seller.toLowerCase() === address?.toLowerCase())
  if (mine.length === 0) return null
  return (
    <section className="mx-auto mt-6 w-full max-w-lg" aria-label="Your listings">
      <h3 className="display mb-3 text-lg font-semibold">Your listings</h3>
      <ul className="space-y-2">
        {mine.map((listing) => (
          <li key={listing.id.toString()} className="card flex items-center justify-between gap-3 rounded-2xl p-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{listing.title}</p>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                {withGrouping(usdc(listing.price).toString())} USDC · arbiter{' '}
                <a href={addressUrl(listing.arbiter)} target="_blank" rel="noopener noreferrer" className="mono">
                  {shortAddress(listing.arbiter)}
                </a>
              </p>
            </div>
            <button
              className="btn btn-ghost !min-h-10 shrink-0 text-xs"
              disabled={tx.busy !== undefined}
              onClick={() =>
                void tx.run(`active-${listing.id}`, listing.active ? 'Delist' : 'Relist', () =>
                  tx.write({ address: ESCROW_ADDRESS as `0x${string}`, abi: escrowAbi, functionName: 'setListingActive', args: [listing.id, !listing.active], chainId: TARGET_CHAIN_ID }),
                )
              }
            >
              {tx.busy === `active-${listing.id}` ? <Loader2 className="size-4 animate-spin" /> : null}
              {listing.active ? 'Delist' : 'Relist'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Orders() {
  const { orders, isLoading, isError } = useMyOrders()
  const { listings } = useListings()
  if (isLoading) return <div className="skeleton h-40 w-full !rounded-3xl" aria-busy="true" />
  if (isError) return <Empty>Could not load your orders from Arc. Try again in a moment.</Empty>
  if (orders.length === 0) return <Empty>No orders yet. Orders where you are the buyer, seller or arbiter appear here.</Empty>
  return (
    <ul className="mx-auto grid max-w-3xl gap-4">
      {orders.map((order) => (
        <OrderCard key={order.id.toString()} order={order} listing={listings.find((listing) => listing.id === order.listingId)} />
      ))}
    </ul>
  )
}

export function MarketplacePanel() {
  const { isConnected } = useAccount()
  const { listings, isLoading, isError, total } = useListings()
  const [tab, setTab] = useState<Tab>('browse')

  if (!ESCROW_ADDRESS) {
    return (
      <section className="card mx-auto flex w-full max-w-md flex-col items-center rounded-3xl p-8 text-center">
        <Rocket className="mb-3 size-10" style={{ color: 'var(--accent-hover)' }} />
        <h1 className="display text-xl font-semibold">Escrow contract not deployed yet</h1>
        <p className="mt-2 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
          The marketplace needs its escrow contract on {NETWORK_NAME}. Once it is deployed and its address is set as VITE_ESCROW_ADDRESS, listings appear here.
        </p>
      </section>
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <Store className="size-5" />
          </div>
          <div>
            <h1 className="display text-2xl font-bold">Escrow marketplace</h1>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              Pay into escrow, release when you are happy
            </p>
          </div>
        </div>
        <div className="card flex rounded-full p-1" role="tablist" aria-label="Marketplace sections">
          {TABS.map((entry) => (
            <button key={entry.id} role="tab" className="tab max-lg:!min-h-11 !min-h-9 !px-4" aria-current={tab === entry.id ? 'page' : undefined} onClick={() => setTab(entry.id)}>
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {isConnected && <CreditBanner />}

      {tab === 'browse' &&
        (isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
            <div className="skeleton h-56 !rounded-3xl" />
            <div className="skeleton h-56 !rounded-3xl" />
          </div>
        ) : isError ? (
          <Empty>Could not load listings from Arc. Try again in a moment.</Empty>
        ) : listings.length === 0 ? (
          <Empty>{total === 0 ? 'No listings yet. Be the first to sell something from the Sell tab.' : 'No listings could be read right now.'}</Empty>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ListingCard key={listing.id.toString()} listing={listing} />
            ))}
          </ul>
        ))}

      {tab === 'sell' &&
        (isConnected ? (
          <>
            <CreateListing onCreated={() => setTab('browse')} />
            <MyListings />
          </>
        ) : (
          <ConnectPrompt message="Connect your wallet to list something for sale." />
        ))}

      {tab === 'orders' && (isConnected ? <Orders /> : <ConnectPrompt message="Connect your wallet to see your orders." />)}
    </div>
  )
}
