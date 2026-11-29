import { useEffect, useMemo, useRef, useState } from 'react'
import { ConnectKitButton } from 'connectkit'
import { useAccount, useReadContract, useSwitchChain } from 'wagmi'
import { erc20Abi, isAddress, type EIP1193Provider } from 'viem'
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2'
import { toast } from 'sonner'
import { AlertTriangle, ArrowDownUp, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Amount, AmountError } from '@/onchain-money'
import { appKit } from '@/lib/bridge'
import { TARGET_CHAIN_ID, USDC_ADDRESS, NETWORK_NAME } from '@/lib/network'
import { parseTxError } from '@/lib/errors'
import { withGrouping } from '@/lib/format'

type Symbol = 'USDC' | 'EURC'

const configuredEurc = import.meta.env.VITE_EURC_ADDRESS as string | undefined
const EURC_ADDRESS = configuredEurc && isAddress(configuredEurc) ? configuredEurc : undefined
const ADDRESSES: Record<Symbol, `0x${string}` | undefined> = { USDC: USDC_ADDRESS, EURC: EURC_ADDRESS }
const SLIPPAGE_OPTIONS = [
  { bps: 50, label: '0.5%' },
  { bps: 100, label: '1%' },
  { bps: 300, label: '3%' },
] as const
const WARN_ABOVE = 100n * 10n ** 6n
const GAS_RESERVE = 100_000n // 0.1 USDC kept back, because Arc pays gas in USDC

const label = { color: 'var(--muted)', letterSpacing: '0.08em' }

interface Quote {
  key: string
  output?: { amount: string; token: string }
  minimum?: string
  fees: { type: string; amount: string; token: string }[]
  error?: string
}

function useTokenBalance(symbol: Symbol) {
  const { address } = useAccount()
  const token = ADDRESSES[symbol]
  const query = useReadContract({
    address: token,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: TARGET_CHAIN_ID,
    query: { enabled: Boolean(address && token), refetchInterval: 15_000 },
  })
  return query.data
}

export default function SwapPanel() {
  const { connector, chainId, isConnected, address } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const queryClient = useQueryClient()

  const [tokenIn, setTokenIn] = useState<Symbol>('USDC')
  const tokenOut: Symbol = tokenIn === 'USDC' ? 'EURC' : 'USDC'
  const [amountText, setAmountText] = useState('')
  const [slippage, setSlippage] = useState<number>(100)
  const [quote, setQuote] = useState<Quote>()
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState<{ amountOut?: string; tokenOut: string; explorerUrl?: string }>()
  const [failure, setFailure] = useState<string>()
  const lock = useRef(false)

  const balanceIn = useTokenBalance(tokenIn)
  const balanceOut = useTokenBalance(tokenOut)

  const parsed = useMemo(() => {
    if (!amountText) return { amount: undefined as Amount | undefined, error: undefined as string | undefined }
    try {
      const amount = Amount.parse(amountText, 6)
      return amount.isPositive() ? { amount, error: undefined } : { amount: undefined, error: 'Enter an amount greater than 0.' }
    } catch (error) {
      return { amount: undefined, error: error instanceof AmountError && error.code === 'TOO_MANY_FRACTION_DIGITS' ? 'Up to 6 decimal places.' : 'Enter a valid amount.' }
    }
  }, [amountText])

  let amountError = parsed.error
  if (!amountError && parsed.amount && balanceIn !== undefined) {
    if (parsed.amount.raw > balanceIn) amountError = `Amount exceeds your ${tokenIn} balance.`
    else if (tokenIn === 'USDC' && parsed.amount.raw + GAS_RESERVE > balanceIn) amountError = 'Keep about 0.1 USDC to pay network fees.'
  }
  const valid = Boolean(parsed.amount && !amountError && balanceIn !== undefined)
  const amountClean = parsed.amount?.toString()
  const quoteKey = valid && connector ? `${tokenIn}>${tokenOut}:${amountClean}:${slippage}:${address}` : undefined

  const getAdapter = async () => {
    if (!connector) throw new Error('Connect your wallet first.')
    if (chainId !== TARGET_CHAIN_ID) await switchChainAsync({ chainId: TARGET_CHAIN_ID })
    const provider = (await connector.getProvider()) as EIP1193Provider
    return createViemAdapterFromProvider({ provider })
  }

  // Review step: quote the swap for the current inputs. Nothing is sent.
  useEffect(() => {
    if (!quoteKey || !amountClean) return
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (!connector) return
          const provider = (await connector.getProvider()) as EIP1193Provider
          const adapter = await createViemAdapterFromProvider({ provider })
          const estimate = await appKit.estimateSwap({
            from: { adapter, chain: 'Arc_Testnet' },
            tokenIn,
            tokenOut,
            amountIn: amountClean,
            config: { slippageBps: slippage },
          })
          if (cancelled) return
          setQuote({
            key: quoteKey,
            output: { amount: estimate.estimatedOutput.amount, token: String(estimate.estimatedOutput.token) },
            minimum: estimate.stopLimit.amount,
            fees: (estimate.fees ?? []).map((fee) => ({ type: String(fee.type), amount: String(fee.amount ?? ''), token: String(fee.token ?? '') })),
          })
        } catch {
          if (!cancelled) setQuote({ key: quoteKey, fees: [], error: 'No swap quote is available for this pair and amount right now.' })
        }
      })()
    }, 700)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey])

  const current = quote && quote.key === quoteKey ? quote : undefined
  const quoting = Boolean(quoteKey) && !current
  const reviewed = Boolean(current?.output)

  const flip = () => {
    setTokenIn(tokenOut)
    setAmountText('')
    setDone(undefined)
  }

  const swap = async () => {
    if (lock.current || !reviewed || !amountClean) return
    lock.current = true
    setRunning(true)
    setFailure(undefined)
    setDone(undefined)
    try {
      const adapter = await getAdapter()
      const result = await appKit.swap({
        from: { adapter, chain: 'Arc_Testnet' },
        tokenIn,
        tokenOut,
        amountIn: amountClean,
        config: { slippageBps: slippage },
      })
      const status = String((result as { progress?: { status?: string } }).progress?.status ?? '')
      if (status === 'FAILED') throw new Error('swap failed')
      setDone({ amountOut: result.amountOut ? String(result.amountOut) : undefined, tokenOut, explorerUrl: result.explorerUrl })
      setAmountText('')
      toast.success('Swap complete')
      void queryClient.invalidateQueries({ queryKey: ['readContract'] })
    } catch (error) {
      const parsedError = parseTxError(error)
      if (!parsedError.cancelled) setFailure('The swap did not go through and nothing was swapped. Check the quote and try again.')
    } finally {
      lock.current = false
      setRunning(false)
    }
  }

  const fmt = (raw: bigint | undefined) => (raw === undefined ? '…' : withGrouping(Amount.fromRaw(raw, 6).toFixed(2)))

  return (
    <section className="card mx-auto w-full max-w-md rounded-3xl p-6" aria-label="Swap">
      <h1 className="display text-2xl font-bold">Swap</h1>
      <p className="mt-1 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
        Swap USDC and EURC on {NETWORK_NAME}. Testnet tokens have no real value.
      </p>

      <label htmlFor="swap-in" className="mt-6 block text-xs font-semibold uppercase" style={label}>
        You pay
      </label>
      <div className="field inner mt-2 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <input
            id="swap-in"
            inputMode="decimal"
            value={amountText}
            disabled={running}
            onChange={(event) => {
              const next = event.target.value.replace(/,/g, '.')
              if (next === '' || /^\d*\.?\d*$/.test(next)) setAmountText(next)
              setDone(undefined)
            }}
            placeholder="0.00"
            autoComplete="off"
            className="display w-full min-w-0 bg-transparent text-4xl font-bold tabular-nums outline-none"
          />
          <span className="shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold" style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)' }}>
            {tokenIn}
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
          <span className="tabular-nums">
            Balance: {fmt(balanceIn)} {tokenIn}
          </span>
          <button
            className="-my-3 min-h-11 min-w-11 pl-3 text-right font-semibold disabled:opacity-40"
            style={{ color: 'var(--accent-hover)' }}
            disabled={balanceIn === undefined || balanceIn === 0n || running}
            onClick={() => {
              if (balanceIn === undefined) return
              const reserve = tokenIn === 'USDC' ? GAS_RESERVE : 0n
              setAmountText(Amount.fromRaw(balanceIn > reserve ? balanceIn - reserve : 0n, 6).toString())
            }}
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

      <div className="my-2 flex justify-center">
        <button className="icon-btn" onClick={flip} disabled={running} aria-label="Reverse the swap direction">
          <ArrowDownUp className="size-4" />
        </button>
      </div>

      <p className="text-xs font-semibold uppercase" style={label}>
        You receive (estimate)
      </p>
      <div className="inner mt-2 rounded-2xl p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="display text-4xl font-bold tabular-nums" style={{ color: current?.output ? 'var(--ink)' : 'var(--subtle)' }}>
            {quoting ? <span className="skeleton inline-block h-9 w-28 align-middle" /> : (current?.output?.amount ?? '0.00')}
          </span>
          <span className="shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold" style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)' }}>
            {tokenOut}
          </span>
        </div>
        <p className="mt-3 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
          Balance: {fmt(balanceOut)} {tokenOut}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase" style={label}>
          Max slippage
        </span>
        <div className="card flex rounded-full p-1" role="group" aria-label="Slippage tolerance">
          {SLIPPAGE_OPTIONS.map((option) => (
            <button key={option.bps} className="tab max-lg:!min-h-11 !min-h-9 !px-3 text-xs" aria-current={slippage === option.bps ? 'page' : undefined} onClick={() => setSlippage(option.bps)} disabled={running}>
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {current?.error && (
        <p className="mt-3 text-xs" style={{ color: 'var(--danger)' }} role="alert">
          {current.error}
        </p>
      )}
      {current?.output && (
        <dl className="inner mt-4 space-y-1.5 rounded-2xl p-3 text-xs">
          <div className="flex justify-between gap-3">
            <dt style={{ color: 'var(--muted)' }}>Minimum you will receive</dt>
            <dd className="font-semibold tabular-nums">
              {current.minimum} {tokenOut}
            </dd>
          </div>
          {current.fees.map((fee) => (
            <div key={fee.type} className="flex justify-between gap-3">
              <dt style={{ color: 'var(--muted)' }}>{fee.type === 'provider' ? 'Provider fee' : `${fee.type} fee`}</dt>
              <dd className="tabular-nums">
                {fee.amount} {fee.token}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {parsed.amount && parsed.amount.raw > WARN_ABOVE && !amountError && (
        <p className="mt-3 flex items-start gap-1.5 text-xs" style={{ color: 'var(--warn)' }}>
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> This is a large swap. Check the quote before you continue.
        </p>
      )}

      {!isConnected ? (
        <ConnectKitButton.Custom>
          {({ show }) => (
            <button className="btn btn-primary mt-6 w-full" onClick={show}>
              Connect wallet
            </button>
          )}
        </ConnectKitButton.Custom>
      ) : (
        <button className="btn btn-primary mt-6 w-full" disabled={!reviewed || running || quoting} onClick={() => void swap()}>
          {running ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Swapping…
            </>
          ) : quoting ? (
            'Getting quote…'
          ) : (
            `Swap ${amountClean ?? ''} ${tokenIn} to ${tokenOut}`.replace('  ', ' ')
          )}
        </button>
      )}
      <p className="mt-3 text-center text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
        Swaps are routed through a swap service provider, a third-party aggregator or Circle, that can change by route. You are subject to its terms of service. Quotes are estimates and rates can move before the swap runs.
      </p>

      {done && (
        <div className="mt-4 text-sm" role="status">
          <p className="flex items-center gap-2 font-semibold" style={{ color: 'var(--success)' }}>
            <CheckCircle2 className="size-4" /> Swapped{done.amountOut ? `: received ${done.amountOut} ${done.tokenOut}` : ''}
          </p>
          {done.explorerUrl && (
            <a href={done.explorerUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--accent-hover)' }}>
              View transaction <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      )}
      {failure && (
        <p className="mt-4 text-sm" style={{ color: 'var(--danger)' }} role="alert">
          {failure}
        </p>
      )}
    </section>
  )
}
