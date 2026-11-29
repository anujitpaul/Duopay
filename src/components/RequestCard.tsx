import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { toast } from 'sonner'
import { CheckCircle2, Clock, Copy, ExternalLink, QrCode, Share2, Trash2 } from 'lucide-react'
import type { HistoryItem } from '@/hooks/useHistory'
import { buildCheckoutLink, type PaymentRequest } from '@/lib/merchant'
import { txUrl } from '@/lib/network'
import { formatDateTime, shortHash, withGrouping } from '@/lib/format'

interface Props {
  merchant: string
  request: PaymentRequest
  paidBy?: HistoryItem
  onRemove: (id: string) => void
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function RequestCard({ merchant, request, paidBy, onRemove }: Props) {
  const [link, setLink] = useState<string>()
  const [showQr, setShowQr] = useState(false)
  const [qr, setQr] = useState<{ link: string; url: string }>()

  // The link depends on where the app is hosted, so it is rebuilt here and never stored.
  useEffect(() => {
    let cancelled = false
    void buildCheckoutLink(merchant, request).then((value) => {
      if (!cancelled) setLink(value)
    })
    return () => {
      cancelled = true
    }
  }, [merchant, request])

  useEffect(() => {
    if (!showQr || !link) return
    let cancelled = false
    QRCode.toDataURL(link, { width: 480, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#122d45', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setQr({ link, url })
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not generate the QR code.')
      })
    return () => {
      cancelled = true
    }
  }, [showQr, link])

  const copy = async () => {
    if (!link) return
    if (await copyText(link)) toast.success('Payment link copied')
    else toast.error('Could not copy the link.')
  }

  const share = async () => {
    if (!link) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Pay with Duopay', text: `Pay ${request.amount} USDC`, url: link })
        return
      } catch (error) {
        if ((error as { name?: string }).name === 'AbortError') return
      }
    }
    await copy()
  }

  const paid = Boolean(paidBy)

  return (
    <li className="inner rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="display text-xl font-bold tabular-nums">
            {withGrouping(request.amount)} <span className="text-sm font-medium" style={{ color: 'var(--subtle)' }}>USDC</span>
          </p>
          <p className="mt-0.5 truncate text-sm" style={{ color: 'var(--muted)' }}>
            {request.memo || 'No description'}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--subtle)' }}>
            Created {formatDateTime(new Date(request.createdAt).toISOString())} · Ref {request.id}
          </p>
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
          style={{
            background: paid ? 'var(--success-bg)' : 'var(--warn-bg)',
            color: paid ? 'var(--success)' : 'var(--warn)',
          }}
        >
          {paid ? <CheckCircle2 className="size-3.5" /> : <Clock className="size-3.5" />}
          {paid ? 'Paid' : 'Awaiting payment'}
        </span>
      </div>

      {paidBy && (
        <a
          href={txUrl(paidBy.hash)}
          target="_blank"
          rel="noopener noreferrer"
          className="mono mt-3 inline-flex items-center gap-1 text-xs font-semibold"
          style={{ color: 'var(--accent-hover)' }}
        >
          Paid {formatDateTime(paidBy.timestamp)} · {shortHash(paidBy.hash)} <ExternalLink className="size-3" />
        </a>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-ghost max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => void copy()} disabled={!link}>
          <Copy className="size-3.5" /> Copy link
        </button>
        <button className="btn btn-ghost max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => void share()} disabled={!link}>
          <Share2 className="size-3.5" /> Share
        </button>
        <button className="btn btn-ghost max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => setShowQr((value) => !value)} disabled={!link}>
          <QrCode className="size-3.5" /> {showQr ? 'Hide QR' : 'QR code'}
        </button>
        <button className="btn max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" style={{ color: 'var(--danger)' }} onClick={() => onRemove(request.id)}>
          <Trash2 className="size-3.5" /> Remove
        </button>
      </div>

      {showQr && (
        <div className="mx-auto mt-4 flex aspect-square w-full max-w-[220px] items-center justify-center overflow-hidden rounded-2xl bg-white p-1">
          {qr && qr.link === link ? (
            <img src={qr.url} alt={`QR code for a ${request.amount} USDC payment link`} className="size-full" />
          ) : (
            <div className="skeleton size-full" />
          )}
        </div>
      )}
    </li>
  )
}
