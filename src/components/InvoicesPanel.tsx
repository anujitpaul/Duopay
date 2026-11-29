import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Copy, FileText, Plus, Printer, Share2, Trash2 } from 'lucide-react'
import { useHistory } from '@/hooks/useHistory'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { MEMO_MAX, loadRequests, matchPayments, saveRequests } from '@/lib/merchant'
import { calculateTotals, loadInvoices, saveInvoices, statusOf, usdcText, type Invoice } from '@/lib/invoice'
import { formatDateTime, withGrouping } from '@/lib/format'
import { ConnectPrompt } from './ConnectPrompt'
import { InvoiceDocument } from './InvoiceDocument'
import { InvoiceForm } from './InvoiceForm'

type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'open'; id: string }

const TONE = {
  paid: { bg: 'var(--success-bg)', fg: 'var(--success)', text: 'Paid' },
  overdue: { bg: 'var(--danger-bg)', fg: 'var(--danger)', text: 'Overdue' },
  awaiting: { bg: 'var(--warn-bg)', fg: 'var(--warn)', text: 'Awaiting payment' },
} as const

function Invoices({ merchant }: { merchant: string }) {
  const [invoices, setInvoices] = useState<Invoice[]>(() => loadInvoices(merchant))
  const [mode, setMode] = useState<Mode>({ kind: 'list' })
  const [link, setLink] = useState<string>()
  const history = useHistory()

  // Each invoice is tracked by a payment request with the same id, so payments are matched the same way as in Merchant.
  const matches = matchPayments(loadRequests(merchant), history.data ?? [])

  const create = (invoice: Invoice, total: string) => {
    const requests = loadRequests(merchant)
    saveRequests(merchant, [{ id: invoice.id, amount: total, memo: `Invoice ${invoice.number}`.slice(0, MEMO_MAX), createdAt: invoice.issuedAt }, ...requests])
    const next = [invoice, ...invoices]
    setInvoices(next)
    saveInvoices(merchant, next)
    setLink(undefined)
    setMode({ kind: 'open', id: invoice.id })
  }

  const remove = (id: string) => {
    const next = invoices.filter((invoice) => invoice.id !== id)
    setInvoices(next)
    saveInvoices(merchant, next)
    saveRequests(merchant, loadRequests(merchant).filter((request) => request.id !== id))
    setMode({ kind: 'list' })
  }

  const setLinkStable = useCallback((value: string) => setLink(value), [])

  if (mode.kind === 'new') return <InvoiceForm existing={invoices} onCreate={create} onCancel={() => setMode({ kind: 'list' })} />

  if (mode.kind === 'open') {
    const invoice = invoices.find((entry) => entry.id === mode.id)
    if (!invoice) return null
    const paidBy = matches.get(invoice.id)
    const share = async () => {
      if (!link) return
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: `Invoice ${invoice.number}`, url: link })
          return
        } catch (error) {
          if ((error as { name?: string }).name === 'AbortError') return
        }
      }
      await copy()
    }
    const copy = async () => {
      if (!link) return
      try {
        await navigator.clipboard.writeText(link)
        toast.success('Payment link copied')
      } catch {
        toast.error('Could not copy the link.')
      }
    }
    return (
      <div>
        <div className="no-print mx-auto mb-4 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2">
          <button className="btn btn-ghost" onClick={() => setMode({ kind: 'list' })}>
            <ArrowLeft className="size-4" /> All invoices
          </button>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => window.print()}>
              <Printer className="size-4" /> Print or save PDF
            </button>
            <button className="btn btn-ghost" onClick={() => void copy()} disabled={!link}>
              <Copy className="size-4" /> Copy pay link
            </button>
            <button className="btn btn-ghost" onClick={() => void share()} disabled={!link}>
              <Share2 className="size-4" /> Share
            </button>
            <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => remove(invoice.id)}>
              <Trash2 className="size-4" /> Delete
            </button>
          </div>
        </div>
        <InvoiceDocument invoice={invoice} merchant={merchant} paidBy={paidBy} onLink={setLinkStable} />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <FileText className="size-5" />
          </div>
          <div>
            <h1 className="display text-2xl font-bold">Invoices</h1>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              Itemized invoices with a built-in USDC payment link
            </p>
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => setMode({ kind: 'new' })}>
          <Plus className="size-4" /> New invoice
        </button>
      </div>

      {history.isError && (
        <p className="mb-3 text-xs" style={{ color: 'var(--danger)' }} role="alert">
          Payment status is unavailable right now, so unpaid invoices may be paid already.
        </p>
      )}

      {invoices.length === 0 ? (
        <p className="card rounded-3xl p-8 text-center text-sm text-pretty" style={{ color: 'var(--muted)' }}>
          No invoices yet. Create one to get a printable invoice with a payment link and QR code. It is marked paid when a matching USDC payment arrives.
        </p>
      ) : (
        <ul className="space-y-3">
          {invoices.map((invoice) => {
            const totals = calculateTotals(invoice.items, invoice.taxPercent)
            const tone = TONE[statusOf(invoice, matches.has(invoice.id))]
            return (
              <li key={invoice.id}>
                <button className="card flex w-full items-center gap-4 rounded-2xl p-4 text-left" onClick={() => { setLink(undefined); setMode({ kind: 'open', id: invoice.id }) }}>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <span className="mono">{invoice.number}</span>
                      <span className="truncate font-normal" style={{ color: 'var(--muted)' }}>
                        {invoice.clientName}
                      </span>
                    </p>
                    <p className="text-xs" style={{ color: 'var(--subtle)' }}>
                      Due {formatDateTime(new Date(invoice.dueAt).toISOString()).split(',').slice(0, 2).join(',')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="display text-lg font-bold tabular-nums">{totals.ok ? withGrouping(usdcText(totals.totals.totalRaw)) : '—'} USDC</p>
                    <span className="mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: tone.bg, color: tone.fg }}>
                      {tone.text}
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function InvoicesPanel() {
  const { address } = useNetworkStatus()
  if (!address) return <ConnectPrompt message="Connect the wallet that should receive payments to create invoices." />
  return <Invoices key={address} merchant={address} />
}
