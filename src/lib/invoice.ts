import { Amount, parseUnitsExact } from '@/onchain-money'

export const MAX_ITEMS = 20

/** What the merchant typed for one line. Amounts stay as text until they are checked. */
export interface InvoiceItem {
  description: string
  qty: string
  unit: string
}

/** Public data only: no keys, nothing secret. */
export interface Invoice {
  /** Same id as the payment request that tracks this invoice's payment. */
  id: string
  number: string
  clientName: string
  clientContact: string
  items: InvoiceItem[]
  taxPercent: string
  note: string
  issuedAt: number
  dueAt: number
}

const storageKey = (merchant: string) => `duopay-invoices:${merchant.toLowerCase()}`

export function loadInvoices(merchant: string): Invoice[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(merchant)) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return (parsed as Partial<Invoice>[]).filter(
      (entry): entry is Invoice =>
        typeof entry.id === 'string' &&
        typeof entry.number === 'string' &&
        typeof entry.clientName === 'string' &&
        Array.isArray(entry.items) &&
        typeof entry.issuedAt === 'number' &&
        typeof entry.dueAt === 'number',
    )
  } catch {
    return []
  }
}

export function saveInvoices(merchant: string, invoices: Invoice[]) {
  try {
    localStorage.setItem(storageKey(merchant), JSON.stringify(invoices))
  } catch {
    // storage unavailable; invoices simply won't persist
  }
}

export function nextInvoiceNumber(invoices: Invoice[]): string {
  const highest = invoices.reduce((max, invoice) => {
    const match = /^INV-(\d+)$/.exec(invoice.number)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `INV-${String(highest + 1).padStart(4, '0')}`
}

export const isValidNumber = (value: string) => /^[A-Za-z0-9-]{1,20}$/.test(value)

export interface Line {
  description: string
  qty: string
  unitRaw: bigint
  lineRaw: bigint
}

export interface Totals {
  lines: Line[]
  subtotalRaw: bigint
  taxBps: number
  taxRaw: bigint
  totalRaw: bigint
}

export type TotalsResult = { ok: true; totals: Totals } | { ok: false; error: string }

const QTY = /^(\d{1,6})(?:\.(\d{1,2}))?$/
const TAX = /^(\d{1,2})(?:\.(\d{1,2}))?$/

/** Exact integer math in microdollars. Line amounts and tax round down, and the total is their sum. */
export function calculateTotals(items: InvoiceItem[], taxPercent: string): TotalsResult {
  if (items.length === 0) return { ok: false, error: 'Add at least one line item.' }
  const lines: Line[] = []
  for (const [index, item] of items.entries()) {
    const row = index + 1
    if (!item.description.trim()) return { ok: false, error: `Line ${row} needs a description.` }
    const qtyMatch = QTY.exec(item.qty.trim())
    if (!qtyMatch) return { ok: false, error: `Line ${row}: enter a quantity such as 1 or 2.5.` }
    const qtyHundredths = BigInt(qtyMatch[1]) * 100n + BigInt((qtyMatch[2] ?? '').padEnd(2, '0'))
    if (qtyHundredths === 0n) return { ok: false, error: `Line ${row}: quantity must be above 0.` }
    let unitRaw: bigint
    try {
      unitRaw = parseUnitsExact(item.unit.trim(), 6)
    } catch {
      return { ok: false, error: `Line ${row}: enter a price with up to 6 decimals.` }
    }
    if (unitRaw <= 0n) return { ok: false, error: `Line ${row}: price must be above 0.` }
    lines.push({ description: item.description.trim(), qty: item.qty.trim(), unitRaw, lineRaw: (unitRaw * qtyHundredths) / 100n })
  }

  let taxBps = 0
  if (taxPercent.trim()) {
    const match = TAX.exec(taxPercent.trim())
    if (!match) return { ok: false, error: 'Tax must be a percentage between 0 and 99.99.' }
    taxBps = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  }
  const subtotalRaw = lines.reduce((sum, line) => sum + line.lineRaw, 0n)
  const taxRaw = (subtotalRaw * BigInt(taxBps)) / 10_000n
  const totalRaw = subtotalRaw + taxRaw
  if (totalRaw <= 0n) return { ok: false, error: 'The invoice total must be above 0.' }
  return { ok: true, totals: { lines, subtotalRaw, taxBps, taxRaw, totalRaw } }
}

export const usdcText = (raw: bigint) => Amount.fromRaw(raw, 6).toString()

export type InvoiceStatus = 'paid' | 'overdue' | 'awaiting'

export function statusOf(invoice: Invoice, paid: boolean, now = Date.now()): InvoiceStatus {
  if (paid) return 'paid'
  return now > invoice.dueAt ? 'overdue' : 'awaiting'
}
