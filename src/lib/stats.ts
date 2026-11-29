import type { HistoryItem } from '@/hooks/useHistory'

export interface DayBucket {
  key: string
  label: string
  received: bigint
  sent: bigint
}

export interface Stats {
  receivedRaw: bigint
  sentRaw: bigint
  receivedCount: number
  sentCount: number
  days: DayBucket[]
  oldest?: string
  topCounterparty?: { address: `0x${string}`; count: number }
}

const DAYS = 7
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`

/** Totals and a 7 day chart from verified transfers only. Nothing here is estimated. */
export function computeStats(items: HistoryItem[], now = new Date()): Stats {
  const days: DayBucket[] = []
  for (let i = DAYS - 1; i >= 0; i -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    days.push({ key: dayKey(date), label: date.toLocaleDateString(undefined, { weekday: 'short' }), received: 0n, sent: 0n })
  }
  const byKey = new Map(days.map((day) => [day.key, day]))

  let receivedRaw = 0n
  let sentRaw = 0n
  let receivedCount = 0
  let sentCount = 0
  const counterparties = new Map<string, { address: `0x${string}`; count: number }>()

  for (const item of items) {
    const bucket = byKey.get(dayKey(new Date(item.timestamp)))
    if (item.type === 'received') {
      receivedRaw += item.amount.raw
      receivedCount += 1
      if (bucket) bucket.received += item.amount.raw
    } else {
      sentRaw += item.amount.raw
      sentCount += 1
      if (bucket) bucket.sent += item.amount.raw
    }
    const key = item.counterparty.toLowerCase()
    const entry = counterparties.get(key) ?? { address: item.counterparty, count: 0 }
    entry.count += 1
    counterparties.set(key, entry)
  }

  const top = [...counterparties.values()].sort((a, b) => b.count - a.count)[0]
  const oldest = items.length > 0 ? items[items.length - 1].timestamp : undefined
  return { receivedRaw, sentRaw, receivedCount, sentCount, days, oldest, topCounterparty: top && top.count > 1 ? top : undefined }
}
