import { useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient } from 'wagmi'
import { erc20Abi } from 'viem'
import { TokenUSDC } from '@web3icons/react'
import { Plus, Split, Trash2 } from 'lucide-react'
import { Amount, AmountError, gasTokenDecimalsFor, gasTokenToUsdc, parseAmount, usdcDecimalsFor } from '@/onchain-money'
import { MAX_RECIPIENTS, computeShares, validateAddress, type SplitEntry, type SplitMode } from '@/lib/split'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'
import { withGrouping } from '@/lib/format'
import { useUsdcBalance } from '@/hooks/useUsdcBalance'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { ConnectPrompt } from './ConnectPrompt'
import { SplitSheet } from './SplitSheet'

const labelStyle = { color: 'var(--muted)', letterSpacing: '0.08em' }

function evenPercents(count: number): string[] {
  const base = Math.floor(10_000 / count)
  const extra = 10_000 - base * count
  return Array.from({ length: count }, (_, i) => ((base + (i < extra ? 1 : 0)) / 100).toFixed(2))
}

export function SplitterPanel() {
  const { address } = useAccount()
  const { isConnected, isWrongChain, isSwitching, switchToTarget } = useNetworkStatus()
  const client = usePublicClient({ chainId: TARGET_CHAIN_ID })
  const { amount: balance } = useUsdcBalance()

  const nextKey = useRef(3)
  const [totalText, setTotalText] = useState('')
  const [mode, setMode] = useState<SplitMode>('equal')
  const [entries, setEntries] = useState<SplitEntry[]>([
    { key: 1, address: '', percent: '50.00' },
    { key: 2, address: '', percent: '50.00' },
  ])
  const [reviewing, setReviewing] = useState(false)

  const total = useMemo(() => {
    if (!totalText) return { error: undefined as string | undefined, amount: undefined as Amount | undefined }
    try {
      const amount = parseAmount(TARGET_CHAIN_ID, totalText)
      return amount.isPositive() ? { amount, error: undefined } : { amount: undefined, error: 'Enter an amount greater than 0.' }
    } catch (caught) {
      const message = caught instanceof AmountError && caught.code === 'TOO_MANY_FRACTION_DIGITS' ? 'USDC supports up to 6 decimal places.' : 'Enter a valid amount.'
      return { amount: undefined, error: message }
    }
  }, [totalText])

  const addressErrors = entries.map((entry) =>
    validateAddress(entry.address, address, entries.filter((other) => other.key !== entry.key).map((other) => other.address)),
  )
  const addressesOk = entries.every((entry, i) => entry.address.trim() !== '' && !addressErrors[i])

  const split = total.amount ? computeShares(total.amount, mode, entries) : undefined
  const splitError = total.amount && mode === 'percent' ? split?.error : total.amount && split?.error ? split.error : undefined

  const firstValid = entries.find((entry, i) => entry.address.trim() && !addressErrors[i])?.address.trim() as `0x${string}` | undefined

  // One real gas estimate for a transfer, multiplied by the number of transfers.
  const feeQuery = useQuery({
    queryKey: ['duopay-split-fee', address, firstValid],
    enabled: Boolean(client && address && firstValid && balance?.isPositive() && !isWrongChain),
    staleTime: 15_000,
    retry: false,
    queryFn: async () => {
      if (!client || !address || !firstValid) throw new Error('not ready')
      const [gas, gasPrice] = await Promise.all([
        client.estimateContractGas({ account: address, address: USDC_ADDRESS, abi: erc20Abi, functionName: 'transfer', args: [firstValid, 1n] }),
        client.getGasPrice(),
      ])
      return gas * gasPrice
    },
  })

  const fee = useMemo(() => {
    if (feeQuery.data === undefined) return undefined
    const native = Amount.fromRaw(feeQuery.data * BigInt(entries.length), gasTokenDecimalsFor(TARGET_CHAIN_ID))
    return gasTokenToUsdc(TARGET_CHAIN_ID, native, 'trunc').add(Amount.fromRaw(1n, usdcDecimalsFor(TARGET_CHAIN_ID)))
  }, [feeQuery.data, entries.length])

  let amountError = total.error
  if (!amountError && total.amount && balance) {
    if (total.amount.gt(balance)) amountError = 'Amount exceeds your USDC balance.'
    else if (fee && total.amount.add(fee).gt(balance)) amountError = 'Not enough left to cover the network fees.'
  }

  const ready = Boolean(total.amount && split?.shares && addressesOk && !amountError && entries.length >= 2 && balance)

  const patch = (key: number, change: Partial<SplitEntry>) =>
    setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)))

  const setPercentEven = (list: SplitEntry[]) => {
    const percents = evenPercents(list.length)
    return list.map((entry, i) => ({ ...entry, percent: percents[i] }))
  }

  const addRecipient = () => {
    if (entries.length >= MAX_RECIPIENTS) return
    setEntries((current) => setPercentEven([...current, { key: nextKey.current++, address: '', percent: '' }]))
  }
  const removeRecipient = (key: number) => {
    if (entries.length <= 2) return
    setEntries((current) => setPercentEven(current.filter((entry) => entry.key !== key)))
  }

  if (!isConnected) return <ConnectPrompt message="Connect a wallet to split a payment between several people." />

  const transfers =
    split?.shares && total.amount
      ? entries.map((entry, i) => ({ address: entry.address.trim() as `0x${string}`, amount: Amount.fromRaw(split.shares![i], usdcDecimalsFor(TARGET_CHAIN_ID)) }))
      : []

  return (
    <section className="card mx-auto w-full max-w-xl rounded-3xl p-6" aria-label="Payment splitter">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-2xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
          <Split className="size-5" />
        </div>
        <div>
          <h1 className="display text-xl font-bold">Payment splitter</h1>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            Pay several people at once on {NETWORK_NAME}
          </p>
        </div>
      </div>

      <label className="mt-6 block text-xs font-semibold uppercase" style={labelStyle} htmlFor="split-total">
        Total to split
      </label>
      <div className="field inner mt-2 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <input
            id="split-total"
            inputMode="decimal"
            value={totalText}
            onChange={(event) => {
              const next = event.target.value.replace(/,/g, '.')
              if (next === '' || /^\d*\.?\d*$/.test(next)) setTotalText(next)
            }}
            placeholder="0.00"
            autoComplete="off"
            className="display w-full min-w-0 bg-transparent text-4xl font-bold tabular-nums outline-none"
          />
          <div className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
            <TokenUSDC variant="branded" size={20} /> USDC
          </div>
        </div>
        <p className="mt-3 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
          Available: {balance ? `${withGrouping(balance.toFixed(2))} USDC` : '…'}
        </p>
      </div>
      {amountError && (
        <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">
          {amountError}
        </p>
      )}

      <div className="mt-5 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase" style={labelStyle}>
          Split
        </span>
        <div className="card flex rounded-full p-1" role="group" aria-label="Split mode">
          {(['equal', 'percent'] as const).map((option) => (
            <button
              key={option}
              className="tab max-lg:!min-h-11 !min-h-9 !px-3 text-xs"
              aria-current={mode === option ? 'page' : undefined}
              onClick={() => {
                setMode(option)
                if (option === 'percent') setEntries((current) => setPercentEven(current))
              }}
            >
              {option === 'equal' ? 'Equally' : 'By percent'}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-3 space-y-3">
        {entries.map((entry, i) => (
          <li key={entry.key}>
            <div className="flex items-center gap-2">
              <div className="field inner flex min-w-0 flex-1 items-center rounded-2xl px-3" style={{ minHeight: 48 }}>
                <input
                  value={entry.address}
                  onChange={(event) => patch(entry.key, { address: event.target.value.trim() })}
                  placeholder={`Recipient ${i + 1} (0x…)`}
                  aria-label={`Recipient ${i + 1} address`}
                  aria-invalid={Boolean(addressErrors[i])}
                  autoComplete="off"
                  spellCheck={false}
                  className="mono w-full bg-transparent py-3 text-xs outline-none"
                />
              </div>
              {mode === 'percent' && (
                <div className="field inner flex w-24 shrink-0 items-center rounded-2xl px-3" style={{ minHeight: 48 }}>
                  <input
                    inputMode="decimal"
                    value={entry.percent}
                    onChange={(event) => {
                      const next = event.target.value
                      if (next === '' || /^\d{0,3}(\.\d{0,2})?$/.test(next)) patch(entry.key, { percent: next })
                    }}
                    aria-label={`Recipient ${i + 1} percent`}
                    className="w-full bg-transparent py-3 text-right text-sm tabular-nums outline-none"
                  />
                  <span className="ml-1 text-sm" style={{ color: 'var(--subtle)' }}>
                    %
                  </span>
                </div>
              )}
              <button className="icon-btn shrink-0" onClick={() => removeRecipient(entry.key)} disabled={entries.length <= 2} aria-label={`Remove recipient ${i + 1}`}>
                <Trash2 className="size-4" />
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between px-1 text-xs">
              <span style={{ color: 'var(--danger)' }} role={addressErrors[i] ? 'alert' : undefined}>
                {addressErrors[i]}
              </span>
              {split?.shares && (
                <span className="font-semibold tabular-nums" style={{ color: 'var(--ink-2)' }}>
                  {withGrouping(Amount.fromRaw(split.shares[i], usdcDecimalsFor(TARGET_CHAIN_ID)).toString())} USDC
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>

      {splitError && (
        <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">
          {splitError}
        </p>
      )}

      <button className="btn btn-ghost mt-3 w-full" onClick={addRecipient} disabled={entries.length >= MAX_RECIPIENTS}>
        <Plus className="size-4" /> Add recipient ({entries.length}/{MAX_RECIPIENTS})
      </button>

      <div className="mt-5 flex items-center justify-between text-sm">
        <span style={{ color: 'var(--muted)' }}>Network fees ({entries.length} transfers, paid in USDC)</span>
        <span className="font-semibold tabular-nums">{fee ? `~${fee.toString()} USDC` : feeQuery.isFetching ? 'Estimating…' : feeQuery.isError ? 'Unavailable' : '—'}</span>
      </div>

      {isWrongChain ? (
        <button className="btn btn-primary mt-6 w-full" onClick={() => void switchToTarget()} disabled={isSwitching}>
          Switch to {NETWORK_NAME}
        </button>
      ) : (
        <button className="btn btn-primary mt-6 w-full" disabled={!ready} onClick={() => setReviewing(true)}>
          Review split
        </button>
      )}
      <p className="mt-3 text-center text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
        Each recipient is a separate transfer, so your wallet asks you to confirm each one.
      </p>

      <AnimatePresence>
        {reviewing && total.amount && transfers.length > 0 && (
          <SplitSheet
            transfers={transfers}
            total={total.amount}
            onClose={(completed) => {
              setReviewing(false)
              if (completed) {
                setTotalText('')
                setEntries((current) => current.map((entry) => ({ ...entry, address: '' })))
              }
            }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
