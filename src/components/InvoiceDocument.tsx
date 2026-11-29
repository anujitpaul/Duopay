import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import type { HistoryItem } from '@/hooks/useHistory'
import { buildCheckoutLink } from '@/lib/merchant'
import { calculateTotals, statusOf, usdcText, type Invoice } from '@/lib/invoice'
import { NETWORK_NAME, txUrl } from '@/lib/network'
import { shortHash, withGrouping } from '@/lib/format'

const INK = '#122d45'
const MUTED = '#5f5a74'
const RULE = '#e4e6ec'

const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
const money = (raw: bigint) => withGrouping(usdcText(raw))

/** The invoice as a white page, so it looks the same on screen, in dark mode, and when printed. */
export function InvoiceDocument({ invoice, merchant, paidBy, onLink }: { invoice: Invoice; merchant: string; paidBy?: HistoryItem; onLink?: (link: string) => void }) {
  const result = calculateTotals(invoice.items, invoice.taxPercent)
  const [pay, setPay] = useState<{ link: string; qr?: string }>()

  const total = result.ok ? usdcText(result.totals.totalRaw) : undefined
  useEffect(() => {
    if (!total) return
    const live = { current: true }
    const request = { id: invoice.id, amount: total, memo: `Invoice ${invoice.number}`, createdAt: invoice.issuedAt }
    void buildCheckoutLink(merchant, request)
      .then(async (link) => {
        const qr = await QRCode.toDataURL(link, { width: 360, margin: 1, errorCorrectionLevel: 'M', color: { dark: INK, light: '#ffffff' } }).catch(() => undefined)
        if (!live.current) return
        setPay({ link, qr })
        onLink?.(link)
      })
    return () => {
      live.current = false
    }
  }, [merchant, invoice.id, invoice.number, invoice.issuedAt, total, onLink])

  if (!result.ok) return <p className="text-sm" style={{ color: 'var(--danger)' }}>This invoice could not be calculated: {result.error}</p>
  const { totals } = result
  const status = statusOf(invoice, Boolean(paidBy))

  return (
    <article className="print-area mx-auto w-full max-w-3xl rounded-2xl p-6 sm:p-10" style={{ background: '#ffffff', color: INK, boxShadow: 'var(--shadow)' }} aria-label={`Invoice ${invoice.number}`}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="display text-3xl font-bold">Invoice</p>
          <p className="mono mt-1 text-sm" style={{ color: MUTED }}>
            {invoice.number}
          </p>
        </div>
        <div className="text-right text-sm">
          <p className="inline-block rounded-full px-3 py-1 text-xs font-bold uppercase" style={{ background: status === 'paid' ? '#dff3e7' : status === 'overdue' ? '#fbe3e8' : '#fdf0d5', color: status === 'paid' ? '#1a8047' : status === 'overdue' ? '#ba2b4c' : '#9a6200', letterSpacing: '0.06em' }}>
            {status === 'paid' ? 'Paid' : status === 'overdue' ? 'Overdue' : 'Awaiting payment'}
          </p>
          <p className="mt-2" style={{ color: MUTED }}>
            Issued {date(invoice.issuedAt)}
          </p>
          <p className="font-semibold">Due {date(invoice.dueAt)}</p>
        </div>
      </header>

      <section className="mt-8 grid gap-6 sm:grid-cols-2" aria-label="Parties">
        <div>
          <p className="text-xs font-bold uppercase" style={{ color: MUTED, letterSpacing: '0.08em' }}>
            From
          </p>
          <p className="mono mt-1 break-all text-xs">{merchant}</p>
          <p className="mt-1 text-xs" style={{ color: MUTED }}>
            Paid in USDC on {NETWORK_NAME}
          </p>
        </div>
        <div>
          <p className="text-xs font-bold uppercase" style={{ color: MUTED, letterSpacing: '0.08em' }}>
            Billed to
          </p>
          <p className="mt-1 text-sm font-semibold">{invoice.clientName || 'Client'}</p>
          {invoice.clientContact && <p className="whitespace-pre-line break-words text-xs" style={{ color: MUTED }}>{invoice.clientContact}</p>}
        </div>
      </section>

      <div className="mt-8 overflow-x-auto">
        <table className="w-full text-sm" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr className="text-left text-xs uppercase" style={{ color: MUTED, letterSpacing: '0.06em', borderBottom: `2px solid ${INK}` }}>
              <th className="py-2 pr-3 font-bold">Description</th>
              <th className="px-3 py-2 text-right font-bold">Qty</th>
              <th className="px-3 py-2 text-right font-bold">Price</th>
              <th className="py-2 pl-3 text-right font-bold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {totals.lines.map((line, index) => (
              <tr key={index} style={{ borderBottom: `1px solid ${RULE}` }}>
                <td className="break-words py-3 pr-3">{line.description}</td>
                <td className="px-3 py-3 text-right tabular-nums">{line.qty}</td>
                <td className="px-3 py-3 text-right tabular-nums">{money(line.unitRaw)}</td>
                <td className="py-3 pl-3 text-right tabular-nums">{money(line.lineRaw)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
        <div className="flex justify-between">
          <dt style={{ color: MUTED }}>Subtotal</dt>
          <dd className="tabular-nums">{money(totals.subtotalRaw)}</dd>
        </div>
        {totals.taxBps > 0 && (
          <div className="flex justify-between">
            <dt style={{ color: MUTED }}>Tax ({(totals.taxBps / 100).toFixed(2)}%)</dt>
            <dd className="tabular-nums">{money(totals.taxRaw)}</dd>
          </div>
        )}
        <div className="flex justify-between pt-2 text-lg font-bold" style={{ borderTop: `2px solid ${INK}` }}>
          <dt>Total due</dt>
          <dd className="display tabular-nums">{money(totals.totalRaw)} USDC</dd>
        </div>
      </dl>

      {invoice.note && (
        <p className="mt-6 whitespace-pre-line break-words text-xs" style={{ color: MUTED }}>
          {invoice.note}
        </p>
      )}

      <section className="mt-8 flex flex-wrap items-center gap-5 rounded-xl p-4" style={{ background: '#f5f5f8' }} aria-label="How to pay">
        {pay?.qr ? <img src={pay.qr} alt="QR code to pay this invoice" className="size-28 rounded-lg bg-white" /> : <div className="size-28 rounded-lg" style={{ background: RULE }} />}
        <div className="min-w-0 flex-1 text-xs">
          {paidBy ? (
            <>
              <p className="text-sm font-bold" style={{ color: '#1a8047' }}>
                Paid {date(Date.parse(paidBy.timestamp))}
              </p>
              <a href={txUrl(paidBy.hash)} target="_blank" rel="noopener noreferrer" className="mono mt-1 inline-block break-all underline">
                Transaction {shortHash(paidBy.hash)}
              </a>
            </>
          ) : (
            <>
              <p className="text-sm font-bold">Pay this invoice</p>
              <p className="mt-1 text-pretty" style={{ color: MUTED }}>
                Scan the code or open the link, connect a wallet and pay {money(totals.totalRaw)} USDC on {NETWORK_NAME}.
              </p>
              {pay?.link && <p className="mono mt-2 break-all">{pay.link}</p>}
            </>
          )}
        </div>
      </section>
    </article>
  )
}
