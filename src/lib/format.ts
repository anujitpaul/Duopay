export const shortAddress = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`

export const shortHash = (value: string) => `${value.slice(0, 10)}…${value.slice(-6)}`

/** Adds thousands separators to a plain decimal string such as "1234.50". */
export function withGrouping(plain: string): string {
  const [whole, fraction] = plain.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction === undefined ? grouped : `${grouped}.${fraction}`
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export const formatDateTime = (iso: string) => dateFormatter.format(new Date(iso))
