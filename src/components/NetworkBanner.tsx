import { AlertTriangle, Loader2 } from 'lucide-react'
import { NETWORK_NAME } from '@/lib/network'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'

export function NetworkBanner() {
  const { isWrongChain, isSwitching, switchToTarget } = useNetworkStatus()
  if (!isWrongChain) return null

  return (
    <div
      className="mx-auto mt-4 flex w-full max-w-5xl flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
      style={{ background: 'var(--warn-bg)', color: 'var(--warn)', border: '1px solid var(--border)' }}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" />
        <p className="text-sm font-medium text-pretty">
          Your wallet is on a different network. Duopay only works on {NETWORK_NAME}.
        </p>
      </div>
      <button className="btn btn-primary shrink-0" onClick={() => void switchToTarget()} disabled={isSwitching}>
        {isSwitching ? <Loader2 className="size-4 animate-spin" /> : null}
        Switch to {NETWORK_NAME}
      </button>
    </div>
  )
}
