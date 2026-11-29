import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { useWaitForTransactionReceipt, useWriteContract } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { erc20Abi } from 'viem'
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, XCircle } from 'lucide-react'
import type { Amount } from '@/onchain-money'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS, txUrl } from '@/lib/network'
import { parseTxError } from '@/lib/errors'
import { shortAddress, shortHash, withGrouping } from '@/lib/format'

interface Props {
  recipient: `0x${string}`
  amount: Amount
  fee?: Amount
  /** Closes the sheet. `completed` is true once the payment was confirmed on chain. */
  onClose: (completed: boolean) => void
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <span style={{ color: 'var(--muted)' }}>{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  )
}

export function ConfirmSheet({ recipient, amount, fee, onClose }: Props) {
  const queryClient = useQueryClient()
  const submitting = useRef(false)
  const { writeContractAsync, data: hash, isPending, error: writeError, reset } = useWriteContract()
  const receipt = useWaitForTransactionReceipt({ hash, chainId: TARGET_CHAIN_ID })

  const parsedWriteError = writeError ? parseTxError(writeError) : undefined
  const status = receipt.data?.status

  const phase = hash
    ? status === 'success'
      ? 'success'
      : status === 'reverted'
        ? 'failed'
        : receipt.isError
          ? 'unverified'
          : 'confirming'
    : isPending
      ? 'signing'
      : 'review'

  const busy = phase === 'signing' || phase === 'confirming'

  // Refresh balance now, and history a couple of times while the explorer index catches up.
  useEffect(() => {
    if (phase !== 'success') return
    void queryClient.invalidateQueries({ queryKey: ['readContract'] })
    const timers = [4_000, 12_000].map((delay) =>
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['duopay-history'] }), delay),
    )
    return () => timers.forEach(clearTimeout)
  }, [phase, queryClient])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose(phase === 'success')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose, phase])

  const send = async () => {
    if (submitting.current || phase !== 'review') return
    submitting.current = true
    try {
      await writeContractAsync({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [recipient, amount.raw],
        chainId: TARGET_CHAIN_ID,
      })
    } catch {
      // surfaced through writeError; allow a deliberate retry
      submitting.current = false
    }
  }

  const close = () => {
    if (!busy) onClose(phase === 'success')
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
      aria-label="Confirm payment"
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
          <div className="mb-5 text-center">
            {phase === 'success' ? (
              <CheckCircle2 className="mx-auto mb-3 size-12" style={{ color: 'var(--success)' }} />
            ) : phase === 'failed' ? (
              <XCircle className="mx-auto mb-3 size-12" style={{ color: 'var(--danger)' }} />
            ) : phase === 'unverified' ? (
              <AlertCircle className="mx-auto mb-3 size-12" style={{ color: 'var(--warn)' }} />
            ) : busy ? (
              <Loader2 className="mx-auto mb-3 size-12 animate-spin" style={{ color: 'var(--accent-hover)' }} />
            ) : null}
            <p className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
              {phase === 'success'
                ? 'Payment sent'
                : phase === 'failed'
                  ? 'Payment failed'
                  : phase === 'unverified'
                    ? 'Status unknown'
                    : phase === 'signing'
                      ? 'Confirm in your wallet'
                      : phase === 'confirming'
                        ? 'Confirming on Arc'
                        : 'You are sending'}
            </p>
            <p className="display mt-1 text-[clamp(1.75rem,9vw,2.25rem)] font-bold tabular-nums">
              {withGrouping(amount.toString())} <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>USDC</span>
            </p>
          </div>

          <div className="inner divide-y rounded-2xl px-4" style={{ borderColor: 'var(--border)' }}>
            <Line label="To">
              <span className="mono text-xs" title={recipient}>
                {shortAddress(recipient)}
              </span>
            </Line>
            <Line label="Network">{NETWORK_NAME}</Line>
            <Line label="Network fee">{fee ? `~${fee.toString()} USDC` : 'Estimating…'}</Line>
            {hash && (
              <Line label="Transaction">
                <a
                  href={txUrl(hash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mono inline-flex items-center gap-1 text-xs"
                  style={{ color: 'var(--accent-hover)' }}
                >
                  {shortHash(hash)} <ExternalLink className="size-3" />
                </a>
              </Line>
            )}
          </div>

          {phase === 'review' && parsedWriteError && !parsedWriteError.cancelled && (
            <p className="mt-4 text-sm" style={{ color: 'var(--danger)' }} role="alert">
              {parsedWriteError.message}
            </p>
          )}
          {phase === 'confirming' && (
            <p className="mt-4 text-center text-xs text-pretty" style={{ color: 'var(--muted)' }}>
              Submitted. Waiting for the network to confirm. Keep this window open.
            </p>
          )}
          {phase === 'failed' && (
            <p className="mt-4 text-center text-sm text-pretty" style={{ color: 'var(--danger)' }}>
              The transaction was included but reverted. No USDC was moved.
            </p>
          )}
          {phase === 'unverified' && (
            <p className="mt-4 text-center text-sm text-pretty" style={{ color: 'var(--warn)' }}>
              We could not read the result from Arc. Your payment may still complete. Check the explorer before retrying.
            </p>
          )}

          </div>
          <div className="sheet-footer grid gap-3 px-5 pt-4 sm:px-6">
            {phase === 'review' && (
              <>
                <button
                  className="btn btn-primary w-full"
                  onClick={() => {
                    reset()
                    void send()
                  }}
                >
                  {parsedWriteError && !parsedWriteError.cancelled ? 'Try again' : 'Confirm and send'}
                </button>
                <button className="btn btn-ghost w-full" onClick={close}>
                  Cancel
                </button>
              </>
            )}
            {phase === 'signing' && (
              <button className="btn btn-primary w-full" disabled>
                <Loader2 className="size-4 animate-spin" /> Waiting for wallet…
              </button>
            )}
            {phase === 'confirming' && (
              <button className="btn btn-primary w-full" disabled>
                <Loader2 className="size-4 animate-spin" /> Confirming…
              </button>
            )}
            {phase === 'unverified' && (
              <button className="btn btn-primary w-full" onClick={() => void receipt.refetch()}>
                Check again
              </button>
            )}
            {(phase === 'success' || phase === 'failed' || phase === 'unverified') && (
              <button className="btn btn-ghost w-full" onClick={close}>
                {phase === 'success' ? 'Done' : 'Close'}
              </button>
            )}
          </div>
        </div>
      </motion.section>
    </motion.div>
  , document.body)
}
