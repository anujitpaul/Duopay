import { useState, type FormEvent } from 'react'
import { isAddress, zeroAddress } from 'viem'
import { useAccount } from 'wagmi'
import { TokenUSDC } from '@web3icons/react'
import { Loader2, Plus } from 'lucide-react'
import { AmountError, parseAmount } from '@/onchain-money'
import { ESCROW_ADDRESS } from '@/lib/escrow'
import { escrowAbi } from '@/lib/escrowAbi'
import { NETWORK_NAME, TARGET_CHAIN_ID } from '@/lib/network'
import { useEscrowTx } from '@/hooks/useEscrow'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

const label = { color: 'var(--muted)', letterSpacing: '0.08em' }
const MAX_TITLE = 80
const MAX_DESCRIPTION = 400

export function CreateListing({ onCreated }: { onCreated: () => void }) {
  const { address } = useAccount()
  const { isWrongChain, isSwitching, switchToTarget } = useNetworkStatus()
  const tx = useEscrowTx()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priceText, setPriceText] = useState('')
  const [arbiter, setArbiter] = useState('')

  let priceError: string | undefined
  let price: bigint | undefined
  if (priceText) {
    try {
      const parsed = parseAmount(TARGET_CHAIN_ID, priceText)
      if (!parsed.isPositive()) priceError = 'Enter a price greater than 0.'
      else if (parsed.raw > 2n ** 96n - 1n) priceError = 'That price is too large.'
      else price = parsed.raw
    } catch (error) {
      priceError = error instanceof AmountError && error.code === 'TOO_MANY_FRACTION_DIGITS' ? 'USDC supports up to 6 decimal places.' : 'Enter a valid price.'
    }
  }

  let arbiterError: string | undefined
  const arb = arbiter.trim()
  if (arb) {
    if (!isAddress(arb)) arbiterError = 'Enter a valid wallet address starting with 0x.'
    else if (arb.toLowerCase() === zeroAddress) arbiterError = 'The arbiter must be a real address.'
    else if (address && arb.toLowerCase() === address.toLowerCase()) arbiterError = 'You cannot be the arbiter of your own listing.'
  }

  const ready = Boolean(title.trim() && price !== undefined && arb && !arbiterError && !priceError)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || price === undefined || !ESCROW_ADDRESS) return
    const ok = await tx.run('create', 'Listing', () =>
      tx.write({
        address: ESCROW_ADDRESS as `0x${string}`,
        abi: escrowAbi,
        functionName: 'createListing',
        args: [title.trim(), description.trim(), price, arb as `0x${string}`],
        chainId: TARGET_CHAIN_ID,
      }),
    )
    if (ok) {
      setTitle('')
      setDescription('')
      setPriceText('')
      setArbiter('')
      onCreated()
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="card mx-auto w-full max-w-lg rounded-3xl p-6">
      <h2 className="display text-xl font-bold">Sell with escrow</h2>
      <p className="mt-1 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
        Buyers pay into escrow. You are paid when they confirm, or automatically after the review window.
      </p>

      <label htmlFor="l-title" className="mt-5 block text-xs font-semibold uppercase" style={label}>
        Title
      </label>
      <div className="field inner mt-2 rounded-2xl px-4">
        <input id="l-title" value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} placeholder="Logo design, 3 revisions" className="w-full bg-transparent py-3 text-sm outline-none" />
      </div>

      <label htmlFor="l-desc" className="mt-4 block text-xs font-semibold uppercase" style={label}>
        Description (optional)
      </label>
      <div className="field inner mt-2 rounded-2xl px-4">
        <textarea id="l-desc" value={description} maxLength={MAX_DESCRIPTION} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What the buyer gets and how it is delivered" className="w-full resize-none bg-transparent py-3 text-sm outline-none" />
      </div>

      <label htmlFor="l-price" className="mt-4 block text-xs font-semibold uppercase" style={label}>
        Price
      </label>
      <div className="field inner mt-2 flex items-center gap-3 rounded-2xl px-4">
        <input
          id="l-price"
          inputMode="decimal"
          value={priceText}
          onChange={(e) => {
            const next = e.target.value.replace(/,/g, '.')
            if (next === '' || /^\d*\.?\d*$/.test(next)) setPriceText(next)
          }}
          placeholder="0.00"
          className="display w-full min-w-0 bg-transparent py-3 text-2xl font-bold tabular-nums outline-none"
        />
        <div className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
          <TokenUSDC variant="branded" size={20} /> USDC
        </div>
      </div>
      {priceError && <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">{priceError}</p>}

      <label htmlFor="l-arb" className="mt-4 block text-xs font-semibold uppercase" style={label}>
        Arbiter wallet
      </label>
      <div className="field inner mt-2 rounded-2xl px-4">
        <input id="l-arb" value={arbiter} onChange={(e) => setArbiter(e.target.value.trim())} placeholder="0x… someone you and buyers trust" spellCheck={false} autoComplete="off" className="mono w-full bg-transparent py-3 text-xs outline-none" />
      </div>
      {arbiterError ? (
        <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">{arbiterError}</p>
      ) : (
        <p className="mt-2 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
          If the buyer opens a dispute, only this wallet can decide how the money is split. Buyers see it before they pay, so pick someone neutral.
        </p>
      )}

      {isWrongChain ? (
        <button type="button" className="btn btn-primary mt-6 w-full" onClick={() => void switchToTarget()} disabled={isSwitching}>
          Switch to {NETWORK_NAME}
        </button>
      ) : (
        <button type="submit" className="btn btn-primary mt-6 w-full" disabled={!ready || tx.busy !== undefined}>
          {tx.busy === 'create' ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          {tx.busy === 'create' ? 'Publishing…' : 'Publish listing'}
        </button>
      )}
    </form>
  )
}
