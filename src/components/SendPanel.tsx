import { useMemo, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient } from 'wagmi'
import { erc20Abi, isAddress, zeroAddress } from 'viem'
import { TokenUSDC } from '@web3icons/react'
import { ArrowUpRight, ClipboardPaste, Info } from 'lucide-react'
import { Amount, AmountError, gasTokenDecimalsFor, gasTokenToUsdc, parseAmount, usdcDecimalsFor } from '@/onchain-money'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'
import { withGrouping } from '@/lib/format'
import type { SendDraft } from '@/lib/assistant'
import { useUsdcBalance } from '@/hooks/useUsdcBalance'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { ConfirmSheet } from './ConfirmSheet'
import { ConnectPrompt } from './ConnectPrompt'

function validateRecipient(value: string, self?: string): { ok: boolean; error?: string } {
  const v = value.trim()
  if (!v) return { ok: false }
  if (!isAddress(v)) return { ok: false, error: 'Enter a valid wallet address starting with 0x.' }
  if (v.toLowerCase() === zeroAddress) return { ok: false, error: 'That address cannot receive funds.' }
  if (v.toLowerCase() === USDC_ADDRESS.toLowerCase()) {
    return { ok: false, error: 'That is the USDC token contract. Sending there would lose your funds.' }
  }
  if (self && v.toLowerCase() === self.toLowerCase()) return { ok: false, error: 'You cannot send to your own wallet.' }
  return { ok: true }
}

function parseInput(value: string): { amount?: Amount; error?: string } {
  if (!value) return {}
  try {
    const amount = parseAmount(TARGET_CHAIN_ID, value)
    if (!amount.isPositive()) return { error: 'Enter an amount greater than 0.' }
    return { amount }
  } catch (error) {
    if (error instanceof AmountError && error.code === 'TOO_MANY_FRACTION_DIGITS') {
      return { error: 'USDC supports up to 6 decimal places.' }
    }
    return { error: 'Enter a valid amount.' }
  }
}

export function SendPanel({ draft, lock = false }: { draft?: SendDraft; lock?: boolean }) {
  const { address } = useAccount()
  const { isConnected, isWrongChain, isSwitching, switchToTarget } = useNetworkStatus()
  const client = usePublicClient({ chainId: TARGET_CHAIN_ID })
  const { amount: balance, isLoading: balanceLoading } = useUsdcBalance()

  const [recipient, setRecipient] = useState(draft?.recipient ?? '')
  const [amountText, setAmountText] = useState(draft?.amount ?? '')
  const [reviewing, setReviewing] = useState(false)

  const recipientCheck = validateRecipient(recipient, address)
  const parsed = parseInput(amountText)
  const recipientAddress = recipient.trim() as `0x${string}`

  // Estimate the network fee from the real transfer call (gas used x current gas price).
  const feeQuery = useQuery({
    queryKey: ['duopay-fee', address, recipientAddress, (parsed.amount?.raw ?? 1n).toString()],
    enabled: Boolean(client && address && recipientCheck.ok && balance && balance.isPositive() && !isWrongChain),
    staleTime: 15_000,
    retry: false,
    queryFn: async () => {
      if (!client || !address || !balance) throw new Error('not ready')
      const value = parsed.amount && parsed.amount.lte(balance) ? parsed.amount.raw : 1n
      const [gas, gasPrice] = await Promise.all([
        client.estimateContractGas({
          account: address,
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'transfer',
          args: [recipientAddress, value],
        }),
        client.getGasPrice(),
      ])
      return gas * gasPrice
    },
  })

  // The fee is paid from the same USDC pool, shown in the 6-decimal view and rounded up.
  const fee = useMemo(() => {
    if (feeQuery.data === undefined) return undefined
    const native = Amount.fromRaw(feeQuery.data, gasTokenDecimalsFor(TARGET_CHAIN_ID))
    return gasTokenToUsdc(TARGET_CHAIN_ID, native, 'trunc').add(Amount.fromRaw(1n, usdcDecimalsFor(TARGET_CHAIN_ID)))
  }, [feeQuery.data])

  let amountError = parsed.error
  if (!amountError && parsed.amount && balance) {
    if (parsed.amount.gt(balance)) amountError = 'Amount exceeds your USDC balance.'
    else if (fee && parsed.amount.add(fee).gt(balance)) amountError = 'Not enough left to cover the network fee.'
  }

  const ready = Boolean(recipientCheck.ok && parsed.amount && !amountError && balance)

  const setMax = () => {
    if (!balance) return
    // Leave headroom for the fee: gas comes out of the same USDC balance.
    const reserve = fee ? fee.mul(2n) : Amount.zero(balance.decimals)
    const max = balance.gt(reserve) ? balance.sub(reserve) : Amount.zero(balance.decimals)
    setAmountText(max.toString())
  }

  const paste = async () => {
    try {
      setRecipient((await navigator.clipboard.readText()).trim())
    } catch {
      // clipboard permission denied; the user can paste manually
    }
  }

  if (!isConnected) return <ConnectPrompt message="Connect a wallet to send USDC on Arc." />

  const closeSheet = (completed: boolean) => {
    setReviewing(false)
    if (completed && !lock) {
      setRecipient('')
      setAmountText('')
    }
  }

  return (
    <section className="card mx-auto w-full max-w-md rounded-3xl p-6" aria-label="Send USDC">
      <h1 className="display text-2xl font-bold">{lock ? 'Pay now' : 'Send USDC'}</h1>
      <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
        Payments settle on {NETWORK_NAME}.
      </p>

      <label className="mt-6 block text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }} htmlFor="recipient">
        Recipient
      </label>
      <div className="field inner mt-2 flex items-center gap-2 rounded-2xl px-4" style={{ minHeight: 52 }}>
        <input
          id="recipient"
          readOnly={lock}
          value={recipient}
          onChange={(event) => setRecipient(event.target.value.trim())}
          placeholder="0x… wallet address"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="mono w-full bg-transparent py-3 text-sm outline-none"
          aria-invalid={Boolean(recipientCheck.error)}
        />
        {!lock && (
          <button className="icon-btn shrink-0" onClick={() => void paste()} aria-label="Paste address" type="button">
            <ClipboardPaste className="size-3.5" />
          </button>
        )}
      </div>
      {recipientCheck.error && (
        <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">
          {recipientCheck.error}
        </p>
      )}

      <label className="mt-5 block text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }} htmlFor="amount">
        Amount
      </label>
      <div className="field inner mt-2 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <input
            id="amount"
            readOnly={lock}
            inputMode="decimal"
            value={amountText}
            onChange={(event) => {
              const next = event.target.value.replace(/,/g, '.')
              if (next === '' || /^\d*\.?\d*$/.test(next)) setAmountText(next)
            }}
            placeholder="0.00"
            autoComplete="off"
            className="display w-full min-w-0 bg-transparent text-4xl font-bold tabular-nums outline-none"
            style={{ color: 'var(--ink)' }}
            aria-invalid={Boolean(amountError)}
          />
          <div className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
            <TokenUSDC variant="branded" size={20} /> USDC
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
          <span className="tabular-nums">
            Available: {balanceLoading || !balance ? '…' : `${withGrouping(balance.toFixed(2))} USDC`}
          </span>
          <button
            className={`-my-3 min-h-11 min-w-11 pl-3 text-right font-semibold disabled:opacity-40 ${lock ? 'hidden' : ''}`}
            style={{ color: 'var(--accent-hover)' }}
            onClick={setMax}
            disabled={!balance || balance.isZero()}
            type="button"
          >
            Max
          </button>
        </div>
      </div>
      {amountError && (
        <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">
          {amountError}
        </p>
      )}

      <div className="mt-5 flex items-center justify-between text-sm">
        <span className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
          <Info className="size-3.5" /> Network fee (paid in USDC)
        </span>
        <span className="font-semibold tabular-nums">
          {fee ? `~${fee.toString()} USDC` : feeQuery.isFetching ? 'Estimating…' : feeQuery.isError ? 'Unavailable' : '—'}
        </span>
      </div>

      {isWrongChain ? (
        <button className="btn btn-primary mt-6 w-full" onClick={() => void switchToTarget()} disabled={isSwitching}>
          Switch to {NETWORK_NAME}
        </button>
      ) : (
        <button className="btn btn-primary mt-6 w-full" disabled={!ready} onClick={() => setReviewing(true)}>
          <ArrowUpRight className="size-4" /> {lock ? 'Review and pay' : 'Review payment'}
        </button>
      )}

      <AnimatePresence>
        {reviewing && parsed.amount && (
          <ConfirmSheet recipient={recipientAddress} amount={parsed.amount} fee={fee} onClose={closeSheet} />
        )}
      </AnimatePresence>
    </section>
  )
}
