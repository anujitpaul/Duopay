import { ConnectKitButton } from 'connectkit'
import { Wallet } from 'lucide-react'

export function ConnectPrompt({ message }: { message: string }) {
  return (
    <div className="card mx-auto flex w-full max-w-md flex-col items-center rounded-3xl p-8 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl" style={{ background: 'var(--surface-muted)' }}>
        <Wallet className="size-6" style={{ color: 'var(--ink)' }} />
      </div>
      <h2 className="display text-xl font-semibold text-balance">Connect your wallet</h2>
      <p className="mt-2 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
        {message}
      </p>
      <ConnectKitButton.Custom>
        {({ show, isConnecting }) => (
          <button className="btn btn-primary mt-6 w-full" onClick={show} disabled={isConnecting}>
            {isConnecting ? 'Connecting…' : 'Connect wallet'}
          </button>
        )}
      </ConnectKitButton.Custom>
    </div>
  )
}
