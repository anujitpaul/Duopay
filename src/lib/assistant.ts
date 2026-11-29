export type Intent =
  | { kind: 'send'; to?: string; amount?: string; badAddress?: boolean }
  | { kind: 'balance' }
  | { kind: 'history' }
  | { kind: 'receive' }
  | { kind: 'fee' }
  | { kind: 'help' }
  | { kind: 'unknown' }

const ADDRESS = /0x[a-fA-F0-9]{40}/
const LOOSE_ADDRESS = /0x[a-zA-Z0-9]{6,}/
const AMOUNT = /(?:\$\s*)?(\d+(?:[.,]\d+)?|\.\d+)\s*(?:usdc|usd|\$|dollars?)?/i

/**
 * Turns a plain-English payment request into an intent. Rule-based and local:
 * nothing typed here leaves the browser, and nothing is ever sent without the
 * user reviewing and confirming it in the Send flow.
 */
export function parseIntent(input: string): Intent {
  const text = input.trim()
  const lower = text.toLowerCase()
  if (!text) return { kind: 'unknown' }

  const exactAddress = ADDRESS.exec(text)?.[0]
  const looseAddress = exactAddress ?? LOOSE_ADDRESS.exec(text)?.[0]
  const withoutAddress = looseAddress ? text.replace(looseAddress, ' ') : text
  const amount = AMOUNT.exec(withoutAddress)?.[1]?.replace(',', '.')

  const wantsSend = /\b(send|pay|transfer|wire|give|tip)\b/.test(lower)
  if (wantsSend) {
    return {
      kind: 'send',
      to: exactAddress,
      amount,
      badAddress: Boolean(looseAddress && !exactAddress),
    }
  }

  if (/\b(balance|how much|funds|wallet have|do i have)\b/.test(lower)) return { kind: 'balance' }
  if (/\b(history|recent|last|latest|transactions?|activity|payments?|received|sent)\b/.test(lower)) return { kind: 'history' }
  if (/\b(receive|request|my address|qr|get paid|deposit)\b/.test(lower)) return { kind: 'receive' }
  if (/\b(fee|fees|gas|cost)\b/.test(lower)) return { kind: 'fee' }
  if (/\b(help|what can you|how do|hello|hi|hey)\b/.test(lower)) return { kind: 'help' }
  return { kind: 'unknown' }
}

/** A prefilled Send form. The assistant only ever fills the form; the user reviews and signs. */
export interface SendDraft {
  id: number
  recipient: string
  amount: string
}
