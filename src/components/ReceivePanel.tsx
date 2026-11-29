import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { toast } from 'sonner'
import { useAccount } from 'wagmi'
import { TokenUSDC } from '@web3icons/react'
import { Check, Copy, ExternalLink, Info, Share2 } from 'lucide-react'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS, USDC_DECIMALS_VIEW, addressUrl } from '@/lib/network'
import { shortAddress } from '@/lib/format'
import { ConnectPrompt } from './ConnectPrompt'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function ReceivePanel() {
  const { address } = useAccount()
  const [qrState, setQrState] = useState<{ address: string; url?: string; failed?: boolean }>()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!address) return
    let cancelled = false
    // The QR always stays dark-on-white so every camera can read it, in both themes.
    QRCode.toDataURL(address, { width: 480, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#122d45', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setQrState({ address, url })
      })
      .catch(() => {
        if (!cancelled) setQrState({ address, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [address])

  const current = qrState?.address === address ? qrState : undefined
  const qr = current?.url
  const qrFailed = current?.failed === true

  if (!address) return <ConnectPrompt message="Connect a wallet to see your receiving address and QR code." />

  const copy = async () => {
    if (await copyText(address)) {
      setCopied(true)
      toast.success('Address copied')
      setTimeout(() => setCopied(false), 1800)
    } else {
      toast.error('Could not copy. Select the address and copy it manually.')
    }
  }

  const share = async () => {
    const text = `My Duopay wallet address on ${NETWORK_NAME}:\n${address}`
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'My Duopay address', text })
        return
      } catch (error) {
        if ((error as { name?: string }).name === 'AbortError') return
      }
    }
    if (await copyText(text)) toast.success('Address copied, ready to paste and share')
    else toast.error('Sharing is not available on this device.')
  }

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 md:grid-cols-[1.1fr_1fr]">
      <section className="card rounded-3xl p-6" aria-label="Receive USDC">
        <h1 className="display text-2xl font-bold">Receive USDC</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
          Share this address or QR code to get paid.
        </p>

        <div className="mx-auto mt-5 flex aspect-square w-full max-w-[260px] items-center justify-center overflow-hidden rounded-2xl bg-white p-1">
          {qr ? (
            <img src={qr} alt={`QR code for wallet address ${address}`} className="size-full" />
          ) : qrFailed ? (
            <p className="px-4 text-center text-xs" style={{ color: '#5f5a74' }}>
              QR code unavailable. Copy your address instead.
            </p>
          ) : (
            <div className="skeleton size-full" />
          )}
        </div>

        <div className="inner mt-5 rounded-2xl p-4">
          <p className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
            Your address
          </p>
          <p className="mono mt-1.5 break-all text-sm" data-testid="wallet-address">
            {address}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button className="btn btn-primary whitespace-nowrap !px-3" onClick={() => void copy()}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy address'}
          </button>
          <button className="btn btn-ghost" onClick={() => void share()}>
            <Share2 className="size-4" /> Share
          </button>
        </div>
      </section>

      <div className="grid content-start gap-4">
        <section className="card rounded-3xl p-6" aria-label="Token information">
          <div className="flex items-center gap-3">
            <TokenUSDC variant="branded" size={36} />
            <div>
              <p className="display text-lg font-semibold">USDC</p>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Native USDC on {NETWORK_NAME}
              </p>
            </div>
          </div>
          <dl className="mt-4 divide-y text-sm" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center justify-between py-2.5">
              <dt style={{ color: 'var(--muted)' }}>Network</dt>
              <dd className="font-semibold">{NETWORK_NAME}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt style={{ color: 'var(--muted)' }}>Chain ID</dt>
              <dd className="font-semibold tabular-nums">{TARGET_CHAIN_ID}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt style={{ color: 'var(--muted)' }}>Decimals</dt>
              <dd className="font-semibold tabular-nums">{USDC_DECIMALS_VIEW}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt style={{ color: 'var(--muted)' }}>Contract</dt>
              <dd>
                <a
                  href={addressUrl(USDC_ADDRESS)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mono -my-2 inline-flex min-h-11 items-center gap-1 text-xs font-semibold"
                  style={{ color: 'var(--accent-hover)' }}
                  title={USDC_ADDRESS}
                >
                  {shortAddress(USDC_ADDRESS)} <ExternalLink className="size-3" />
                </a>
              </dd>
            </div>
          </dl>
        </section>

        <section
          className="flex gap-3 rounded-3xl p-5 text-sm"
          style={{ background: 'var(--warn-bg)', color: 'var(--warn)', border: '1px solid var(--border)' }}
          aria-label="Network notice"
        >
          <Info className="mt-0.5 size-5 shrink-0" />
          <p className="text-pretty">
            Only send USDC on <strong>{NETWORK_NAME}</strong> to this address. Funds sent from another network will not
            arrive and may be lost.
          </p>
        </section>
      </div>
    </div>
  )
}
