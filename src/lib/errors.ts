export interface ParsedError {
  /** True when the user simply closed the wallet prompt; not an error to show. */
  cancelled: boolean
  message: string
}

type ErrorLike = { code?: number | string; message?: string; shortMessage?: string; cause?: unknown; name?: string }

function collect(error: unknown): string {
  const parts: string[] = []
  let current = error as ErrorLike | undefined
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (current.shortMessage) parts.push(current.shortMessage)
    if (current.message) parts.push(current.message)
    current = current.cause as ErrorLike | undefined
  }
  return parts.join(' ').toLowerCase()
}

function hasCode(error: unknown, code: number): boolean {
  let current = error as ErrorLike | undefined
  for (let depth = 0; current && depth < 5; depth += 1) {
    if (current.code === code) return true
    current = current.cause as ErrorLike | undefined
  }
  return false
}

export function parseTxError(error: unknown): ParsedError {
  const text = collect(error)

  if (hasCode(error, 4001) || text.includes('user rejected') || text.includes('user denied') || text.includes('rejected the request')) {
    return { cancelled: true, message: 'Request cancelled in your wallet.' }
  }
  if (text.includes('insufficient funds') || text.includes('exceeds balance') || text.includes('transfer amount exceeds')) {
    return { cancelled: false, message: 'Insufficient balance to cover this payment and the network fee.' }
  }
  if (text.includes('chain mismatch') || text.includes('does not match the target chain')) {
    return { cancelled: false, message: 'Your wallet is on a different network. Switch networks and try again.' }
  }
  if (text.includes('reverted')) {
    return { cancelled: false, message: 'The network rejected this transfer. Nothing was sent.' }
  }
  if (text.includes('timeout') || text.includes('timed out') || text.includes('network') || text.includes('fetch') || text.includes('http request failed')) {
    return { cancelled: false, message: 'Network issue reaching Arc. Check your connection and try again.' }
  }
  return { cancelled: false, message: 'Something went wrong. Please try again.' }
}
