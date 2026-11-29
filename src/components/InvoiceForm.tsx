import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { MAX_ITEMS, calculateTotals, isValidNumber, nextInvoiceNumber, usdcText, type Invoice, type InvoiceItem } from '@/lib/invoice'
import { newRequestId } from '@/lib/merchant'
import { withGrouping } from '@/lib/format'

const label = { color: 'var(--muted)', letterSpacing: '0.08em' }
const DAY_MS = 86_400_000

const toDateInput = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const endOfDay = (value: string) => {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59).getTime()
}

const emptyItem = (): InvoiceItem => ({ description: '', qty: '1', unit: '' })

function Field({ children }: { children: ReactNode }) {
  return <div className="field inner rounded-2xl px-4">{children}</div>
}

export function InvoiceForm({ existing, onCreate, onCancel }: { existing: Invoice[]; onCreate: (invoice: Invoice, total: string) => void; onCancel: () => void }) {
  const [number, setNumber] = useState(() => nextInvoiceNumber(existing))
  const [clientName, setClientName] = useState('')
  const [clientContact, setClientContact] = useState('')
  const [items, setItems] = useState<InvoiceItem[]>([emptyItem()])
  const [taxPercent, setTaxPercent] = useState('')
  const [note, setNote] = useState('')
  const [due, setDue] = useState(() => toDateInput(Date.now() + 14 * DAY_MS))
  const [today] = useState(() => toDateInput(Date.now()))

  const result = useMemo(() => calculateTotals(items, taxPercent), [items, taxPercent])
  const numberTaken = existing.some((invoice) => invoice.number.toLowerCase() === number.toLowerCase())
  const numberError = !isValidNumber(number) ? 'Use letters, numbers and dashes, up to 20 characters.' : numberTaken ? 'You already used this number.' : undefined
  const dueError = !due || due < today ? 'Choose a due date from today onward.' : undefined
  const ready = result.ok && !numberError && !dueError && clientName.trim().length > 0

  const patch = (index: number, change: Partial<InvoiceItem>) => setItems((current) => current.map((item, i) => (i === index ? { ...item, ...change } : item)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!ready || !result.ok) return
    onCreate(
      {
        id: newRequestId(),
        number: number.trim(),
        clientName: clientName.trim(),
        clientContact: clientContact.trim(),
        items: items.map((item) => ({ description: item.description.trim(), qty: item.qty.trim(), unit: item.unit.trim() })),
        taxPercent: taxPercent.trim(),
        note: note.trim(),
        issuedAt: Date.now(),
        dueAt: endOfDay(due),
      },
      usdcText(result.totals.totalRaw),
    )
  }

  return (
    <form onSubmit={submit} className="card mx-auto w-full max-w-2xl rounded-3xl p-6">
      <h2 className="display text-xl font-bold">New invoice</h2>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="inv-number" className="block text-xs font-semibold uppercase" style={label}>
            Invoice number
          </label>
          <div className="mt-2">
            <Field>
              <input id="inv-number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={20} className="mono w-full bg-transparent py-3 text-sm outline-none" />
            </Field>
          </div>
          {numberError && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{numberError}</p>}
        </div>
        <div>
          <label htmlFor="inv-due" className="block text-xs font-semibold uppercase" style={label}>
            Due date
          </label>
          <div className="mt-2">
            <Field>
              <input id="inv-due" type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} className="w-full bg-transparent py-3 text-sm outline-none" />
            </Field>
          </div>
          {dueError && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{dueError}</p>}
        </div>
      </div>

      <label htmlFor="inv-client" className="mt-4 block text-xs font-semibold uppercase" style={label}>
        Client name
      </label>
      <div className="mt-2">
        <Field>
          <input id="inv-client" value={clientName} onChange={(e) => setClientName(e.target.value)} maxLength={80} placeholder="Acme Studio" className="w-full bg-transparent py-3 text-sm outline-none" />
        </Field>
      </div>
      <label htmlFor="inv-contact" className="mt-4 block text-xs font-semibold uppercase" style={label}>
        Client details (optional)
      </label>
      <div className="mt-2">
        <Field>
          <textarea id="inv-contact" value={clientContact} onChange={(e) => setClientContact(e.target.value)} maxLength={200} rows={2} placeholder="Email, address or wallet" className="w-full resize-none bg-transparent py-3 text-sm outline-none" />
        </Field>
      </div>

      <p className="mt-6 text-xs font-semibold uppercase" style={label}>
        Line items
      </p>
      <ul className="mt-2 space-y-2">
        {items.map((item, index) => (
          <li key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 border-b pb-3 sm:grid-cols-[1fr_4.5rem_6rem_auto] sm:border-0 sm:pb-0" style={{ borderColor: 'var(--border)' }}>
            <div className="col-span-3 sm:col-span-1">
            <Field>
              <input value={item.description} onChange={(e) => patch(index, { description: e.target.value })} maxLength={120} placeholder="Description" aria-label={`Item ${index + 1} description`} className="w-full bg-transparent py-3 text-sm outline-none" />
            </Field>
            </div>
            <Field>
              <input inputMode="decimal" value={item.qty} onChange={(e) => /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) && patch(index, { qty: e.target.value })} placeholder="Qty" aria-label={`Item ${index + 1} quantity`} className="w-full bg-transparent py-3 text-right text-sm tabular-nums outline-none" />
            </Field>
            <Field>
              <input inputMode="decimal" value={item.unit} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && patch(index, { unit: e.target.value })} placeholder="Price" aria-label={`Item ${index + 1} unit price`} className="w-full bg-transparent py-3 text-right text-sm tabular-nums outline-none" />
            </Field>
            <button type="button" className="icon-btn" disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, i) => i !== index))} aria-label={`Remove item ${index + 1}`}>
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-ghost mt-3" disabled={items.length >= MAX_ITEMS} onClick={() => setItems((current) => [...current, emptyItem()])}>
        <Plus className="size-4" /> Add item
      </button>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="inv-tax" className="block text-xs font-semibold uppercase" style={label}>
            Tax % (optional)
          </label>
          <div className="mt-2">
            <Field>
              <input id="inv-tax" inputMode="decimal" value={taxPercent} onChange={(e) => /^\d{0,2}(\.\d{0,2})?$/.test(e.target.value) && setTaxPercent(e.target.value)} placeholder="0" className="w-full bg-transparent py-3 text-sm tabular-nums outline-none" />
            </Field>
          </div>
        </div>
        <div>
          <label htmlFor="inv-note" className="block text-xs font-semibold uppercase" style={label}>
            Note (optional)
          </label>
          <div className="mt-2">
            <Field>
              <input id="inv-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Thanks for your business" className="w-full bg-transparent py-3 text-sm outline-none" />
            </Field>
          </div>
        </div>
      </div>

      <div className="inner mt-5 rounded-2xl p-4 text-sm">
        {result.ok ? (
          <dl className="space-y-1">
            <div className="flex justify-between">
              <dt style={{ color: 'var(--muted)' }}>Subtotal</dt>
              <dd className="tabular-nums">{withGrouping(usdcText(result.totals.subtotalRaw))}</dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: 'var(--muted)' }}>Tax</dt>
              <dd className="tabular-nums">{withGrouping(usdcText(result.totals.taxRaw))}</dd>
            </div>
            <div className="flex justify-between pt-1 text-base font-bold">
              <dt>Total</dt>
              <dd className="display tabular-nums">{withGrouping(usdcText(result.totals.totalRaw))} USDC</dd>
            </div>
          </dl>
        ) : (
          <p style={{ color: 'var(--muted)' }}>{result.error}</p>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          Create invoice
        </button>
      </div>
    </form>
  )
}
