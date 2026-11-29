import { useEffect, useMemo, useRef, useState } from 'react'
import { ConnectKitButton } from 'connectkit'
import { useAccount, useReadContract, useSwitchChain } from 'wagmi'
import { erc20Abi, type EIP1193Provider } from 'viem'
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2'
import type { BridgeResult } from '@circle-fin/app-kit'
import { TokenUSDC } from '@web3icons/react'
import { toast } from 'sonner'
import { AlertTriangle, ArrowDownUp, CheckCircle2, ExternalLink, Loader2, RotateCcw, XCircle } from 'lucide-react'
import { Amount, AmountError } from '@/onchain-money'
import { BRIDGE_CHAINS, appKit, chainName, chainUsdc, onBridgeEvent, withAddChainFallback, type BridgeChain } from '@/lib/bridge'
import { parseTxError } from '@/lib/errors'
import { withGrouping } from '@/lib/format'

const WARN_ABOVE = 100n * 10n ** 6n
const ARC_GAS_RESERVE = 100_000n // 0.1 USDC kept back on Arc, where gas is paid in USDC
const STEPS = [
  { key: 'approve', label: 'Allow USDC' },
  { key: 'burn', label: 'Burn on source chain' },
  { key: 'fetchAttestation', label: 'Circle attestation' },
  { key: 'mint', label: 'Mint on destination' },
] as const

const label = { color: 'var(--muted)', letterSpacing: '0.08em' }

interface EstimateView {
  key: string
  fees: { type: string; token: string; amount: string | null }[]
  gas: { name: string; token: string; chain: string; amount: string | null }[]
}

function ChainSelect({ value, onChange, exclude, id }: { value: BridgeChain; onChange: (c: BridgeChain) => void; exclude: BridgeChain; id: string }) {
  return (
    <select
      id={id}
      value={value.id}
      onChange={(event) => onChange(BRIDGE_CHAINS.find((chain) => chain.id === Number(event.target.value)) ?? value)}
      className="inner w-full rounded-2xl px-4 py-3 text-sm font-semibold outline-none"
      style={{ color: 'var(--ink)', minHeight: 48 }}
    >
      {BRIDGE_CHAINS.map((chain) => (
        <option key={chain.id} value={chain.id} disabled={chain.id === exclude.id}>
          {chainName(chain.id)}
        </option>
      ))}
    </select>
  )
}

export default function BridgePanel() {
  const { address, connector, chainId, isConnected } = useAccount()
  const { switchChainAsync } = useSwitchChain()

  const [from, setFrom] = useState<BridgeChain>(BRIDGE_CHAINS[0])
  const [to, setTo] = useState<BridgeChain>(BRIDGE_CHAINS[2])
  const [amountText, setAmountText] = useState('')
  const [running, setRunning] = useState(false)
  const [seen, setSeen] = useState<Record<string, string | undefined>>({})
  const [result, setResult] = useState<BridgeResult<string>>()
  const [failure, setFailure] = useState<string>()
  const [estimate, setEstimate] = useState<EstimateView>()
  const lock = useRef(false)

  const balanceQuery = useReadContract({
    address: chainUsdc(from.id),
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: from.id,
    query: { enabled: Boolean(address), refetchInterval: 15_000 },
  })
  const balance = balanceQuery.data

  const parsed = useMemo(() => {
    if (!amountText) return { error: undefined as string | undefined, amount: undefined as Amount | undefined }
    try {
      const amount = Amount.parse(amountText, 6)
      if (!amount.isPositive()) return { amount: undefined, error: 'Enter an amount greater than 0.' }
      return { amount, error: undefined }
    } catch (error) {
      return { amount: undefined, error: error instanceof AmountError && error.code === 'TOO_MANY_FRACTION_DIGITS' ? 'USDC supports up to 6 decimal places.' : 'Enter a valid amount.' }
    }
  }, [amountText])

  let amountError = parsed.error
  if (!amountError && parsed.amount && balance !== undefined) {
    if (parsed.amount.raw > balance) amountError = `Amount exceeds your USDC balance on ${chainName(from.id)}.`
    else if (from.id === 5042002 && parsed.amount.raw + ARC_GAS_RESERVE > balance) amountError = 'Keep about 0.1 USDC on Arc to pay network fees.'
  }
  const valid = Boolean(parsed.amount && !amountError && balance !== undefined)
  const amountClean = parsed.amount?.toString()

  const estimateKey = valid && connector ? `${from.id}>${to.id}:${amountClean}:${address}` : undefined

  const createAdapter = async () => {
    if (!connector) throw new Error('Connect your wallet first.')
    const provider = (await connector.getProvider()) as EIP1193Provider
    return createViemAdapterFromProvider({ provider: withAddChainFallback(provider, BRIDGE_CHAINS.map((chain) => chain.viem)) })
  }

  // Quote the fees for the current inputs. Nothing is sent.
  useEffect(() => {
    if (!estimateKey || !amountClean) return
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const adapter = await createAdapter()
          const quote = await appKit.estimateBridge({ from: { adapter, chain: from.kit }, to: { adapter, chain: to.kit, useForwarder: true }, amount: amountClean })
          if (cancelled) return
          setEstimate({
            key: estimateKey,
            fees: quote.fees.map((fee) => ({ type: fee.type, token: fee.token, amount: fee.amount })),
            gas: quote.gasFees.map((gas) => ({ name: gas.name, token: gas.token, chain: String(gas.blockchain), amount: gas.fees?.fee ?? null })),
          })
        } catch {
          if (!cancelled) setEstimate({ key: estimateKey, fees: [], gas: [] })
        }
      })()
    }, 700)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimateKey])

  useEffect(
    () =>
      onBridgeEvent((event) => {
        const step = STEPS.find((entry) => event.method.endsWith(entry.key))
        if (step) setSeen((current) => ({ ...current, [step.key]: event.txHash ?? 'done' }))
      }),
    [],
  )

  const quote = estimate && estimate.key === estimateKey ? estimate : undefined
  const estimating = Boolean(estimateKey) && !quote

  const flip = () => {
    setFrom(to)
    setTo(from)
  }

  const run = async () => {
    if (lock.current || !valid || !amountClean || !connector) return
    lock.current = true
    setRunning(true)
    setFailure(undefined)
    setResult(undefined)
    setSeen({})
    try {
      if (chainId !== from.id) await switchChainAsync({ chainId: from.id })
      const adapter = await createAdapter()
      const outcome = await appKit.bridge({
        from: { adapter, chain: from.kit },
        to: { adapter, chain: to.kit, useForwarder: true },
        amount: amountClean,
      })
      setResult(outcome)
      if (outcome.state === 'success') {
        toast.success('Bridge complete')
        setAmountText('')
      }
      void balanceQuery.refetch()
    } catch (error) {
      const parsedError = parseTxError(error)
      if (!parsedError.cancelled) setFailure(parsedError.message === 'Something went wrong. Please try again.' ? 'The bridge could not start. Nothing was moved.' : parsedError.message)
    } finally {
      lock.current = false
      setRunning(false)
    }
  }

  // Resumes from the failed step. Never starts the transfer over, which could pay twice.
  const retry = async () => {
    if (lock.current || !result) return
    lock.current = true
    setRunning(true)
    setFailure(undefined)
    try {
      const adapter = await createAdapter()
      const outcome = await appKit.retryBridge(result, { from: adapter, to: adapter })
      setResult(outcome)
      if (outcome.state === 'success') toast.success('Bridge complete')
      void balanceQuery.refetch()
    } catch {
      setFailure('The retry could not finish. Your funds are safe. Try again in a moment.')
    } finally {
      lock.current = false
      setRunning(false)
    }
  }

  const failedStep = result?.state === 'error' ? result.steps.find((step) => step.state === 'error') : undefined
  const showProgress = running || Boolean(result)

  return (
    <section className="card mx-auto w-full max-w-md rounded-3xl p-6" aria-label="Bridge USDC">
      <h1 className="display text-2xl font-bold">Bridge USDC</h1>
      <p className="mt-1 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
        Move USDC between Arc and other testnets with Circle's CCTP. The same wallet receives it.
      </p>

      <label htmlFor="bridge-from" className="mt-6 block text-xs font-semibold uppercase" style={label}>
        From
      </label>
      <div className="mt-2">
        <ChainSelect id="bridge-from" value={from} exclude={to} onChange={(chain) => setFrom(chain)} />
      </div>

      <div className="my-2 flex justify-center">
        <button className="icon-btn" onClick={flip} disabled={running} aria-label="Swap source and destination">
          <ArrowDownUp className="size-4" />
        </button>
      </div>

      <label htmlFor="bridge-to" className="block text-xs font-semibold uppercase" style={label}>
        To
      </label>
      <div className="mt-2">
        <ChainSelect id="bridge-to" value={to} exclude={from} onChange={(chain) => setTo(chain)} />
      </div>

      <label htmlFor="bridge-amount" className="mt-5 block text-xs font-semibold uppercase" style={label}>
        Amount
      </label>
      <div className="field inner mt-2 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <input
            id="bridge-amount"
            inputMode="decimal"
            value={amountText}
            disabled={running}
            onChange={(event) => {
              const next = event.target.value.replace(/,/g, '.')
              if (next === '' || /^\d*\.?\d*$/.test(next)) setAmountText(next)
            }}
            placeholder="0.00"
            autoComplete="off"
            className="display w-full min-w-0 bg-transparent text-4xl font-bold tabular-nums outline-none"
          />
          <div className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
            <TokenUSDC variant="branded" size={20} /> USDC
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
          <span className="tabular-nums">
            {chainName(from.id)} balance: {balance === undefined ? '…' : `${withGrouping(Amount.fromRaw(balance, 6).toFixed(2))} USDC`}
          </span>
          <button
            className="-my-3 min-h-11 min-w-11 pl-3 text-right font-semibold disabled:opacity-40"
            style={{ color: 'var(--accent-hover)' }}
            disabled={balance === undefined || balance === 0n || running}
            onClick={() => {
              if (balance === undefined) return
              const reserve = from.id === 5042002 ? ARC_GAS_RESERVE : 0n
              setAmountText(Amount.fromRaw(balance > reserve ? balance - reserve : 0n, 6).toString())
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
      {parsed.amount && parsed.amount.raw > WARN_ABOVE && !amountError && (
        <p className="mt-2 flex items-start gap-1.5 text-xs" style={{ color: 'var(--warn)' }}>
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> This is a large transfer. Check the chains before you continue.
        </p>
      )}

      {valid && (
        <dl className="inner mt-4 space-y-1.5 rounded-2xl p-3 text-xs">
          <div className="flex justify-between gap-3">
            <dt style={{ color: 'var(--muted)' }}>Route</dt>
            <dd className="font-semibold">
              {chainName(from.id)} to {chainName(to.id)}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt style={{ color: 'var(--muted)' }}>Recipient</dt>
            <dd className="mono font-semibold" title={address}>
              Your wallet
            </dd>
          </div>
          {estimating && (
            <div className="flex justify-between gap-3">
              <dt style={{ color: 'var(--muted)' }}>Fees</dt>
              <dd>Estimating…</dd>
            </div>
          )}
          {quote && quote.fees.length === 0 && quote.gas.length === 0 && (
            <div className="flex justify-between gap-3">
              <dt style={{ color: 'var(--muted)' }}>Fees</dt>
              <dd>Estimate unavailable</dd>
            </div>
          )}
          {quote?.fees.map((fee) => (
            <div key={fee.type} className="flex justify-between gap-3">
              <dt style={{ color: 'var(--muted)' }}>{fee.type === 'forwarder' ? 'Circle relay fee' : fee.type === 'provider' ? 'Protocol fee' : 'Service fee'}</dt>
              <dd className="tabular-nums">{fee.amount ? `${fee.amount} ${fee.token}` : '—'}</dd>
            </div>
          ))}
          {quote?.gas
            .filter((gas) => gas.amount)
            .map((gas) => (
              <div key={`${gas.name}-${gas.chain}`} className="flex justify-between gap-3">
                <dt style={{ color: 'var(--muted)' }}>Gas, {gas.name}</dt>
                <dd className="tabular-nums">
                  ~{gas.amount} {gas.token}
                </dd>
              </div>
            ))}
        </dl>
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
        <button className="btn btn-primary mt-6 w-full" disabled={!valid || running} onClick={() => void run()}>
          {running ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Bridging… keep this tab open
            </>
          ) : (
            `Bridge ${amountClean ?? ''} USDC`.replace('  ', ' ')
          )}
        </button>
      )}
      <p className="mt-3 text-center text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
        Testnet only. Your wallet will ask you to switch to {chainName(from.id)} and confirm. Need test USDC?{' '}
        <a href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer" className="font-semibold underline">
          Get it here
        </a>
        .
      </p>

      {showProgress && (
        <ol className="mt-5 space-y-2" aria-label="Bridge progress" aria-live="polite">
          {STEPS.map((step, index) => {
            const done = result ? result.steps.some((entry) => entry.name.toLowerCase().includes(step.key.toLowerCase()) && entry.state === 'success') || Boolean(seen[step.key]) : Boolean(seen[step.key])
            const firstPending = !done && STEPS.slice(0, index).every((prev) => Boolean(seen[prev.key]) || (result?.steps.some((entry) => entry.name.toLowerCase().includes(prev.key.toLowerCase()) && entry.state === 'success') ?? false))
            const isFailed = failedStep ? failedStep.name.toLowerCase().includes(step.key.toLowerCase()) : false
            return (
              <li key={step.key} className="inner flex items-center gap-3 rounded-2xl p-3 text-sm">
                {isFailed ? <XCircle className="size-5" style={{ color: 'var(--danger)' }} /> : done ? <CheckCircle2 className="size-5" style={{ color: 'var(--success)' }} /> : running && firstPending ? <Loader2 className="size-5 animate-spin" style={{ color: 'var(--accent-hover)' }} /> : <span className="size-5 rounded-full border" style={{ borderColor: 'var(--border-strong)' }} />}
                <span className="flex-1 font-medium">{step.label}</span>
              </li>
            )
          })}
        </ol>
      )}

      {result && (
        <div className="mt-4 text-sm">
          {result.state === 'success' ? (
            <p className="font-semibold" style={{ color: 'var(--success)' }}>
              {result.amount} USDC is now on {chainName(to.id)}.
            </p>
          ) : (
            <div role="alert">
              <p className="font-semibold" style={{ color: 'var(--danger)' }}>
                The bridge stopped{failedStep ? ` at "${failedStep.name}"` : ''}. {failedStep?.errorMessage ?? ''}
              </p>
              <p className="mt-1 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
                Retrying continues from where it stopped and never pays twice.
              </p>
              <button className="btn btn-primary mt-3" onClick={() => void retry()} disabled={running}>
                <RotateCcw className="size-4" /> Retry
              </button>
            </div>
          )}
          <ul className="mt-3 space-y-1.5">
            {result.steps
              .filter((step) => step.explorerUrl)
              .map((step) => (
                <li key={`${step.name}-${step.txHash}`}>
                  <a href={step.explorerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--accent-hover)' }}>
                    {step.name} transaction <ExternalLink className="size-3" />
                  </a>
                </li>
              ))}
          </ul>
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
