import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isAddress, zeroAddress } from 'viem'
import { ArrowUp, Bot, ShieldCheck } from 'lucide-react'
import { parseAmount } from '@/onchain-money'
import { parseIntent, type Intent, type SendDraft } from '@/lib/assistant'
import { NETWORK_NAME, TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'
import { formatDateTime, shortAddress, withGrouping } from '@/lib/format'
import { useHistory, HistoryError } from '@/hooks/useHistory'
import { useUsdcBalance } from '@/hooks/useUsdcBalance'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import type { View } from './Header'

interface Action {
  label: string
  view: View
  draft?: Omit<SendDraft, 'id'>
}
interface Message {
  id: number
  role: 'user' | 'assistant'
  text: string
  action?: Action
}

const SUGGESTIONS = ['What is my balance?', 'Show my recent payments', 'How do I receive USDC?', 'Send 1 USDC to 0x…']

const GREETING: Message = {
  id: 0,
  role: 'assistant',
  text: 'Hi, I am your payment assistant. Ask about your balance or recent payments, or tell me what to send, like "send 5 USDC to 0x…". I only fill in the form. You always review and confirm before anything is sent.',
}

export function AssistantPanel({ onNavigate, onDraft }: { onNavigate: (v: View) => void; onDraft: (draft: Omit<SendDraft, 'id'>) => void }) {
  const { address, isConnected } = useNetworkStatus()
  const { amount: balance, isLoading: balanceLoading, isError: balanceError } = useUsdcBalance()
  const history = useHistory()
  const [messages, setMessages] = useState<Message[]>([GREETING])
  const [input, setInput] = useState('')
  const nextId = useRef(1)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length])

  const reply = (intent: Intent): Omit<Message, 'id' | 'role'> => {
    if (intent.kind === 'help' || intent.kind === 'unknown') {
      return {
        text:
          intent.kind === 'unknown'
            ? 'I did not catch that. I can check your balance, list recent payments, show your receiving address, or prepare a payment. Try "send 5 USDC to 0x…".'
            : 'I can check your balance, list recent verified payments, open your receiving address, explain fees, or prepare a payment for you to review.',
      }
    }
    if (intent.kind === 'receive') {
      return {
        text: address
          ? `Your address on ${NETWORK_NAME} is ${address}. Open Receive for the QR code and copy button.`
          : 'Connect your wallet and I will show your receiving address and QR code.',
        action: address ? { label: 'Open Receive', view: 'receive' } : undefined,
      }
    }
    if (intent.kind === 'fee') {
      return {
        text: 'Network fees on Arc are paid in USDC, from the same balance you send. You will see a live estimate on the Send screen once a recipient is entered.',
        action: { label: 'Open Send', view: 'send' },
      }
    }
    if (!isConnected) return { text: 'Connect your wallet first, then ask me again.' }

    if (intent.kind === 'balance') {
      if (balanceLoading) return { text: 'Still loading your balance. Ask again in a moment.' }
      if (balanceError || !balance) return { text: 'I could not read your balance from Arc right now. Try again shortly.' }
      return { text: `You have ${withGrouping(balance.toFixed(2))} USDC on ${NETWORK_NAME}.` }
    }

    if (intent.kind === 'history') {
      if (history.isLoading) return { text: 'Still loading your history. Ask again in a moment.' }
      if (history.isError) {
        return { text: history.error instanceof HistoryError ? history.error.message : 'I could not load your history right now.' }
      }
      const items = (history.data ?? []).slice(0, 3)
      if (items.length === 0) return { text: 'No verified USDC transfers found for this wallet yet.' }
      const lines = items.map(
        (item) =>
          `${item.type === 'received' ? 'Received' : 'Sent'} ${withGrouping(item.amount.toString())} USDC ${item.type === 'received' ? 'from' : 'to'} ${shortAddress(item.counterparty)} on ${formatDateTime(item.timestamp)}`,
      )
      return { text: `Your latest verified payments:\n${lines.join('\n')}`, action: { label: 'Open History', view: 'history' } }
    }

    // send
    if (intent.badAddress) {
      return { text: 'That does not look like a valid wallet address. It should start with 0x and be 42 characters long.' }
    }
    if (!intent.to && !intent.amount) {
      return { text: 'Tell me who to pay and how much, for example "send 5 USDC to 0x…".', action: { label: 'Open Send', view: 'send' } }
    }
    if (!intent.to) {
      return {
        text: `Got it, ${intent.amount} USDC. Who should receive it? Paste their wallet address.`,
        action: { label: 'Open Send', view: 'send', draft: { recipient: '', amount: intent.amount ?? '' } },
      }
    }
    const to = intent.to.toLowerCase()
    if (!isAddress(intent.to) || to === zeroAddress) return { text: 'That address cannot receive funds. Check it and try again.' }
    if (to === USDC_ADDRESS.toLowerCase()) return { text: 'That is the USDC token contract. Sending there would lose your funds.' }
    if (address && to === address.toLowerCase()) return { text: 'That is your own wallet. Choose another recipient.' }
    if (!intent.amount) {
      return {
        text: `Got it, ${shortAddress(intent.to)}. How much USDC should I prepare?`,
        action: { label: 'Open Send', view: 'send', draft: { recipient: intent.to, amount: '' } },
      }
    }
    let parsed
    try {
      parsed = parseAmount(TARGET_CHAIN_ID, intent.amount)
    } catch {
      return { text: 'USDC supports up to 6 decimal places. Please use a valid amount.' }
    }
    if (!parsed.isPositive()) return { text: 'The amount must be greater than 0.' }
    if (balance && parsed.gt(balance)) {
      return { text: `That is more than your balance of ${withGrouping(balance.toFixed(2))} USDC. Try a smaller amount.` }
    }
    return {
      text: `Ready: ${parsed.toString()} USDC to ${shortAddress(intent.to)} on ${NETWORK_NAME}. I have not sent anything. Review it in Send and confirm in your wallet.`,
      action: { label: 'Review in Send', view: 'send', draft: { recipient: intent.to, amount: parsed.toString() } },
    }
  }

  const ask = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const userMessage: Message = { id: nextId.current++, role: 'user', text: trimmed }
    const assistantMessage: Message = { id: nextId.current++, role: 'assistant', ...reply(parseIntent(trimmed)) }
    setMessages((previous) => [...previous, userMessage, assistantMessage])
    setInput('')
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    ask(input)
  }

  const runAction = (action: Action) => {
    if (action.draft) onDraft(action.draft)
    onNavigate(action.view)
  }

  return (
    <section className="card mx-auto flex w-full max-w-2xl flex-col rounded-3xl p-5 sm:p-6" aria-label="Payment assistant">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-2xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
          <Bot className="size-5" />
        </div>
        <div>
          <h1 className="display text-xl font-bold">Payment assistant</h1>
          <p className="flex items-center gap-1 text-xs" style={{ color: 'var(--muted)' }}>
            <ShieldCheck className="size-3.5" /> Runs in your browser. Never sends without your confirmation.
          </p>
        </div>
      </div>

      <div className="mt-5 flex max-h-[52dvh] min-h-[280px] flex-col gap-3 overflow-y-auto pr-1" role="log" aria-live="polite">
        {messages.map((message) => (
          <div key={message.id} className={`flex flex-col ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className="max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm text-pretty"
              style={
                message.role === 'user'
                  ? { background: 'var(--accent)', color: 'var(--accent-ink)' }
                  : { background: 'var(--surface-muted)', border: '1px solid var(--border)' }
              }
            >
              {message.text}
            </div>
            {message.action && (
              <button className="btn btn-ghost mt-2 max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => runAction(message.action as Action)}>
                {message.action.label}
              </button>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            className="min-h-11 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            style={{ background: 'var(--surface-muted)', border: '1px solid var(--border)', color: 'var(--ink-2)' }}
            onClick={() => (suggestion.endsWith('…') ? setInput('Send 1 USDC to ') : ask(suggestion))}
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="field inner mt-3 flex items-center gap-2 rounded-2xl pl-4 pr-1.5" style={{ minHeight: 52 }}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask or say: send 5 USDC to 0x…"
          aria-label="Message the payment assistant"
          autoComplete="off"
          spellCheck={false}
          className="w-full bg-transparent py-3 text-sm outline-none"
        />
        <button type="submit" className="icon-btn shrink-0" disabled={!input.trim()} aria-label="Send message">
          <ArrowUp className="size-4" />
        </button>
      </form>
    </section>
  )
}
