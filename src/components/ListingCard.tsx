import type { ReactNode } from 'react'
import { ConnectKitButton } from 'connectkit'
import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { Loader2, ShieldCheck } from 'lucide-react'
import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { ESCROW_ADDRESS, REVIEW_WINDOW_S, DELIVERY_WINDOW_S, DAY, type ListingView } from '@/lib/escrow'
import { escrowAbi } from '@/lib/escrowAbi'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS, addressUrl } from '@/lib/network'
import { shortAddress, withGrouping } from '@/lib/format'
import { useEscrowTx } from '@/hooks/useEscrow'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useUsdcBalance } from '@/hooks/useUsdcBalance'

export const usdc = (raw: bigint) => Amount.fromRaw(raw, usdcDecimalsFor(TARGET_CHAIN_ID))

export function ListingCard({ listing }: { listing: ListingView }) {
  const { address } = useAccount()
  const { isConnected, isWrongChain, isSwitching, switchToTarget } = useNetworkStatus()
  const { amount: balance } = useUsdcBalance()
  const tx = useEscrowTx()

  const allowance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'allowance',
    args: address && ESCROW_ADDRESS ? [address, ESCROW_ADDRESS] : undefined,
    chainId: TARGET_CHAIN_ID,
    query: { enabled: Boolean(address && ESCROW_ADDRESS) },
  })

  const me = address?.toLowerCase()
  const isSeller = listing.seller.toLowerCase() === me
  const isArbiter = listing.arbiter.toLowerCase() === me
  const price = usdc(listing.price)
  const needsApproval = allowance.data !== undefined && allowance.data < listing.price
  const tooPoor = balance !== undefined && balance.raw < listing.price

  const approve = async () => {
    const ok = await tx.run(`approve-${listing.id}`, 'Approve USDC', () =>
      tx.write({ address: USDC_ADDRESS, abi: erc20Abi, functionName: 'approve', args: [ESCROW_ADDRESS as `0x${string}`, listing.price], chainId: TARGET_CHAIN_ID }),
    )
    if (ok) await allowance.refetch()
  }

  const buy = async () => {
    const ok = await tx.run(`buy-${listing.id}`, 'Purchase', () =>
      tx.write({ address: ESCROW_ADDRESS as `0x${string}`, abi: escrowAbi, functionName: 'buy', args: [listing.id], chainId: TARGET_CHAIN_ID }),
    )
    if (ok) await allowance.refetch()
  }

  const busy = tx.busy !== undefined

  let action: ReactNode
  if (!listing.active) action = <button className="btn btn-ghost w-full" disabled>No longer available</button>
  else if (!isConnected) {
    action = (
      <ConnectKitButton.Custom>
        {({ show }) => (
          <button className="btn btn-primary w-full" onClick={show}>
            Connect wallet to buy
          </button>
        )}
      </ConnectKitButton.Custom>
    )
  } else if (isWrongChain) {
    action = (
      <button className="btn btn-primary w-full" onClick={() => void switchToTarget()} disabled={isSwitching}>
        Switch to {NETWORK_NAME}
      </button>
    )
  } else if (isSeller) action = <button className="btn btn-ghost w-full" disabled>This is your listing</button>
  else if (isArbiter) action = <button className="btn btn-ghost w-full" disabled>You are the arbiter</button>
  else if (tooPoor) action = <button className="btn btn-ghost w-full" disabled>Not enough USDC</button>
  else if (needsApproval) {
    action = (
      <button className="btn btn-primary w-full" onClick={() => void approve()} disabled={busy}>
        {tx.busy === `approve-${listing.id}` ? <Loader2 className="size-4 animate-spin" /> : null}
        Step 1 of 2: allow {withGrouping(price.toString())} USDC
      </button>
    )
  } else {
    action = (
      <button className="btn btn-primary w-full" onClick={() => void buy()} disabled={busy || allowance.isLoading}>
        {tx.busy === `buy-${listing.id}` ? <Loader2 className="size-4 animate-spin" /> : null}
        Pay {withGrouping(price.toString())} USDC into escrow
      </button>
    )
  }

  return (
    <li className="card flex flex-col rounded-3xl p-5" style={{ opacity: listing.active ? 1 : 0.7 }}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="display text-lg font-semibold text-balance">{listing.title}</h3>
        <p className="display shrink-0 text-xl font-bold tabular-nums">
          {withGrouping(price.toString())} <span className="text-xs font-medium" style={{ color: 'var(--subtle)' }}>USDC</span>
        </p>
      </div>
      {listing.description && (
        <p className="mt-2 whitespace-pre-line break-words text-sm text-pretty" style={{ color: 'var(--ink-2)' }}>
          {listing.description}
        </p>
      )}
      <dl className="mt-4 space-y-1.5 text-xs">
        <div className="flex justify-between gap-3">
          <dt style={{ color: 'var(--muted)' }}>Seller</dt>
          <dd>
            <a href={addressUrl(listing.seller)} target="_blank" rel="noopener noreferrer" className="mono" title={listing.seller}>
              {shortAddress(listing.seller)}
            </a>
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt style={{ color: 'var(--muted)' }}>Arbiter (settles disputes)</dt>
          <dd>
            <a href={addressUrl(listing.arbiter)} target="_blank" rel="noopener noreferrer" className="mono" title={listing.arbiter}>
              {shortAddress(listing.arbiter)}
            </a>
          </dd>
        </div>
      </dl>
      <p className="mt-3 flex items-start gap-1.5 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        Your USDC is held by the contract. Seller has {DELIVERY_WINDOW_S / DAY} days to deliver, you have {REVIEW_WINDOW_S / DAY} days to review. Only buy if you trust the arbiter.
      </p>
      <div className="mt-4">{action}</div>
    </li>
  )
}
