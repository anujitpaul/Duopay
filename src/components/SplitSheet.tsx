import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { usePublicClient, useWriteContract } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { erc20Abi } from 'viem'
import { CheckCircle2, CircleDashed, ExternalLink, Loader2, XCircle } from 'lucide-react'
import type { Amount } from '@/onchain-money'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS, txUrl } from '@/lib/network'
import { parseTxError } from '@/lib/errors'
import { shortAddress, shortHash, withGrouping } from '@/lib/format'

export interface SplitTransfer {
  address: `0x${string}`
  amount: Amount
}

type RowStatus = 'queued' | 'signing' | 'confirming' | 'success' | 'reverted' | 'rejected' | 'error' | 'unknown'

interface Row extends SplitTransfer {
  status: RowStatus
  hash?: `0x${string}`
  error?: string
}

/** Only rows that provably moved no money may be sent again. A submitted tx of unknown result never is. */
const RESENDABLE: ReadonlySet<RowStatus> = new Set(['queued', 'rejected', 'error', 'reverted'])

const LABEL: Record<RowStatus, string> = {
  queued: 'Queued',
  signing: 'Confirm in wallet',
  confirming: 'Confirming',
  success: 'Paid',
  reverted: 'Failed',
  rejected: 'Cancelled',
  error: 'Not sent',
  unknown: 'Status unknown',
}

function StatusIcon({ status }: { status: RowStatus }) {
  if (status === 'success') return <CheckCircle2 className="size-5" style={{ color: 'var(--success)' }} />
  if (status === 'signing' || status === 'confirming') return <Loader2 className="size-5 animate-spin" style={{ color: 'var(--accent-hover)' }} />
  if (status === 'reverted' || status === 'error') return <XCircle className="size-5" style={{ color: 'var(--danger)' }} />
  if (status === 'unknown') return <XCircle className="size-5" style={{ color: 'var(--warn)' }} />
  return <CircleDashed className="size-5" style={{ color: 'var(--subtle)' }} />
}

export function SplitSheet({ transfers, total, onClose }: { transfers: SplitTransfer[]; total: Amount; onClose: (completed: boolean) => void }) {
  const queryClient = useQueryClient()
  const client = usePublicClient({ chainId: TARGET_CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const [rows, setRows] = useState<Row[]>(() => transfers.map((transfer) => ({ ...transfer, status: 'queued' })))
  const [running, setRunning] = useState(false)
  const rowsRef = useRef<Row[]>(rows)
  const runningRef = useRef(false)

  const update = (index: number, patch: Partial<Row>) => {
    rowsRef.current = rowsRef.current.map((row, i) => (i === index ? { ...row, ...patch } : row))
    setRows(rowsRef.current)
  }

  const paid = rows.filter((row) => row.status === 'success').length
  const allPaid = paid === rows.length
  const started = rows.some((row) => row.status !== 'queued')
  const hasWork = rows.some((row) => RESENDABLE.has(row.status))

  useEffect(() => {
    if (paid === 0) return
    void queryClient.invalidateQueries({ queryKey: ['readContract'] })
    const timers = [4_000, 12_000].map((delay) => setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['duopay-history'] }), delay))
    return () => timers.forEach(clearTimeout)
  }, [paid, queryClient])

  const run = async () => {
    if (runningRef.current || !client) return
    runningRef.current = true
    setRunning(true)
    try {
      for (let i = 0; i < rowsRef.current.length; i += 1) {
        const row = rowsRef.current[i]
        if (!RESENDABLE.has(row.status)) continue
        update(i, { status: 'signing', error: undefined, hash: undefined })

        let hash: `0x${string}`
        try {
          hash = await writeContractAsync({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'transfer',
            args: [row.address, row.amount.raw],
            chainId: TARGET_CHAIN_ID,
          })
        } catch (caught) {
          const parsed = parseTxError(caught)
          update(i, { status: parsed.cancelled ? 'rejected' : 'error', error: parsed.message })
          break
        }

        update(i, { status: 'confirming', hash })
        try {
          const receipt = await client.waitForTransactionReceipt({ hash })
          update(i, { status: receipt.status === 'success' ? 'success' : 'reverted' })
          if (receipt.status !== 'success') break
        } catch {
          update(i, { status: 'unknown' })
          break
        }
      }
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }

  const checkAgain = async (index: number) => {
    const hash = rowsRef.current[index].hash
    if (!client || !hash) return
    try {
      const receipt = await client.getTransactionReceipt({ hash })
      update(index, { status: receipt.status === 'success' ? 'success' : 'reverted' })
    } catch {
      // still unknown; the explorer link lets the user verify
    }
  }

  const close = () => {
    if (!running) onClose(allPaid)
  }

  return createPortal(
    <motion.div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Confirm split payment"
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <motion.section
        className="card sheet-panel relative w-full max-w-md overflow-hidden rounded-t-3xl sm:rounded-3xl"
        style={{ background: 'var(--surface-strong)' }}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="sheet-body px-5 pt-6 sm:px-6">
          <p className="text-center text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
            {allPaid ? 'Split complete' : started ? `${paid} of ${rows.length} paid` : 'You are splitting'}
          </p>
          <p className="display mt-1 text-center text-[clamp(1.75rem,9vw,2.25rem)] font-bold tabular-nums">
            {withGrouping(total.toString())} <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>USDC</span>
          </p>
          <p className="mt-1 text-center text-xs" style={{ color: 'var(--muted)' }}>
            {rows.length} separate transfers on {NETWORK_NAME}. Your wallet asks you to confirm each one.
          </p>

          <ul className="mt-5 space-y-2">
            {rows.map((row, index) => (
              <li key={row.address} className="inner rounded-2xl p-3">
                <div className="flex items-center gap-3">
                  <StatusIcon status={row.status} />
                  <div className="min-w-0 flex-1">
                    <p className="mono truncate text-xs" title={row.address}>
                      {shortAddress(row.address)}
                    </p>
                    <p className="text-xs" style={{ color: row.status === 'success' ? 'var(--success)' : 'var(--muted)' }}>
                      {LABEL[row.status]}
                    </p>
                  </div>
                  <span className="display text-sm font-semibold tabular-nums">{withGrouping(row.amount.toString())}</span>
                </div>
                {row.error && (
                  <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }} role="alert">
                    {row.error}
                  </p>
                )}
                {row.status === 'reverted' && (
                  <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }}>
                    The network rejected this transfer. No USDC moved.
                  </p>
                )}
                {row.status === 'unknown' && (
                  <p className="mt-2 text-xs" style={{ color: 'var(--warn)' }}>
                    We could not read the result. It may still complete, so it will not be sent again.{' '}
                    <button className="font-semibold underline" onClick={() => void checkAgain(index)}>
                      Check again
                    </button>
                  </p>
                )}
                {row.hash && (
                  <a
                    href={txUrl(row.hash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono mt-2 inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: 'var(--accent-hover)' }}
                  >
                    {shortHash(row.hash)} <ExternalLink className="size-3" />
                  </a>
                )}
              </li>
            ))}
          </ul>

          </div>
          <div className="sheet-footer grid gap-3 px-5 pt-4 sm:px-6">
            {!allPaid && hasWork && (
              <button className="btn btn-primary w-full" onClick={() => void run()} disabled={running}>
                {running ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Sending…
                  </>
                ) : started ? (
                  'Resume remaining transfers'
                ) : (
                  `Start (${rows.length} confirmations)`
                )}
              </button>
            )}
            <button className="btn btn-ghost w-full" onClick={close} disabled={running}>
              {allPaid ? 'Done' : started ? 'Close' : 'Cancel'}
            </button>
          </div>
        </div>
      </motion.section>
    </motion.div>
  , document.body)
}
