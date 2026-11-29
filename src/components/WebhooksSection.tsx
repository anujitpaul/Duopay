import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSignMessage } from 'wagmi'
import { AlertTriangle, Check, CheckCircle2, Clock, Copy, ExternalLink, KeyRound, Send, Trash2, Webhook, XCircle } from 'lucide-react'
import { ApiError, SAMPLE_PAYLOAD, VERIFY_SNIPPET, api, type ServiceHealth, type WebhookDelivery, type WebhookEndpoint } from '@/lib/webhooks'
import { buildAuthMessage } from '@/lib/webhookAuth'
import { txUrl } from '@/lib/network'
import { formatDateTime, shortHash } from '@/lib/format'

const iso = (ms: number) => formatDateTime(new Date(ms).toISOString())

function DeliveryRow({ delivery }: { delivery: WebhookDelivery }) {
  const tone = delivery.status === 'delivered' ? 'success' : delivery.status === 'failed' ? 'danger' : 'warn'
  const Icon = delivery.status === 'delivered' ? CheckCircle2 : delivery.status === 'failed' ? XCircle : Clock
  return (
    <li className="inner rounded-2xl p-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: `var(--${tone})` }}>
          <Icon className="size-4" />
          {delivery.status === 'delivered' ? 'Delivered' : delivery.status === 'failed' ? 'Failed' : `Retrying (attempt ${delivery.attempts})`}
        </span>
        <span style={{ color: 'var(--muted)' }}>{iso(delivery.createdAt)}</span>
      </div>
      <p className="mt-1.5">
        <span className="font-semibold">{delivery.type === 'payment.test' ? 'Test event' : `Payment received${delivery.amount ? `: ${delivery.amount} USDC` : ''}`}</span>
        {delivery.lastStatusCode ? <span style={{ color: 'var(--muted)' }}> · HTTP {delivery.lastStatusCode}</span> : null}
      </p>
      {delivery.lastError && delivery.status !== 'delivered' && (
        <p className="mt-1" style={{ color: 'var(--danger)' }}>
          {delivery.lastError}
          {delivery.status === 'pending' ? ` · next try ${iso(delivery.nextAttemptAt)}` : ''}
        </p>
      )}
      {delivery.txHash && (
        <a href={txUrl(delivery.txHash)} target="_blank" rel="noopener noreferrer" className="mono mt-1.5 inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent-hover)' }}>
          {shortHash(delivery.txHash)} <ExternalLink className="size-3" />
        </a>
      )}
    </li>
  )
}

export function WebhooksSection({ merchant }: { merchant: string }) {
  const queryClient = useQueryClient()
  const { signMessageAsync } = useSignMessage()
  const [token, setToken] = useState<string>()
  const [url, setUrl] = useState('')
  const [reveal, setReveal] = useState<{ url: string; secret: string }>()
  const [copied, setCopied] = useState(false)

  const health = useQuery({ queryKey: ['wh-health'], queryFn: () => api<ServiceHealth>('/health'), refetchInterval: 15_000, retry: false })

  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) setToken(undefined)
    toast.error(error instanceof Error ? error.message : 'Something went wrong.')
  }

  const endpoints = useQuery({
    queryKey: ['wh-endpoints', token],
    enabled: Boolean(token),
    queryFn: () => api<{ endpoints: WebhookEndpoint[] }>('/endpoints', { token }),
    retry: false,
  })
  const deliveries = useQuery({
    queryKey: ['wh-deliveries', token],
    enabled: Boolean(token),
    queryFn: () => api<{ deliveries: WebhookDelivery[] }>('/deliveries', { token }),
    refetchInterval: 8_000,
    retry: false,
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['wh-endpoints'] })
    void queryClient.invalidateQueries({ queryKey: ['wh-deliveries'] })
  }

  const signIn = useMutation({
    mutationFn: async () => {
      const issuedAt = new Date().toISOString()
      const signature = await signMessageAsync({ message: buildAuthMessage(merchant, issuedAt) })
      return api<{ token: string }>('/auth', { method: 'POST', body: { address: merchant, issuedAt, signature } })
    },
    onSuccess: (data) => setToken(data.token),
    onError: (error) => {
      if (!/reject|denied|cancel/i.test(String((error).message))) onError(error)
    },
  })
  const create = useMutation({
    mutationFn: () => api<{ endpoint: WebhookEndpoint; secret: string }>('/endpoints', { method: 'POST', token, body: { url } }),
    onSuccess: (data) => {
      setReveal({ url: data.endpoint.url, secret: data.secret })
      setUrl('')
      refresh()
    },
    onError,
  })
  const remove = useMutation({
    mutationFn: (id: string) => api('/endpoints/' + id, { method: 'DELETE', token }),
    onSuccess: refresh,
    onError,
  })
  const test = useMutation({
    mutationFn: (id: string) => api('/endpoints/' + id + '/test', { method: 'POST', token }),
    onSuccess: () => {
      toast.success('Test event queued')
      refresh()
    },
    onError,
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (url.trim()) create.mutate()
  }

  const copySecret = async () => {
    if (!reveal) return
    try {
      await navigator.clipboard.writeText(reveal.secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Could not copy. Select the secret and copy it manually.')
    }
  }

  const offline = health.isError
  const info = health.data

  return (
    <section className="card rounded-3xl p-5 sm:p-6 md:col-span-2" aria-label="Payment webhooks">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <Webhook className="size-5" />
          </div>
          <div>
            <h2 className="display text-lg font-semibold">Payment webhooks</h2>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              Get a signed HTTPS call to your server when USDC arrives in your wallet.
            </p>
          </div>
        </div>
        {info && (
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: info.scanError ? 'var(--warn-bg)' : 'var(--success-bg)', color: info.scanError ? 'var(--warn)' : 'var(--success)' }}>
            <span className="size-2 rounded-full" style={{ background: 'currentColor' }} />
            {info.scanError ? 'Watcher reconnecting' : info.behind === undefined ? 'Starting' : info.behind > 5 ? `Catching up (${info.behind} blocks behind)` : 'Watching Arc live'}
          </span>
        )}
      </div>

      {offline && (
        <p className="mt-5 flex items-start gap-2 text-sm" style={{ color: 'var(--danger)' }} role="alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          The webhook service is offline, so webhooks cannot be managed or delivered right now. Start it with "bun run server".
        </p>
      )}

      {!offline && !token && (
        <div className="mt-5">
          <p className="text-sm text-pretty" style={{ color: 'var(--muted)' }}>
            Sign a message with this wallet to manage its webhooks. Signing is free and does not send a transaction.
          </p>
          <button className="btn btn-primary mt-4" onClick={() => signIn.mutate()} disabled={signIn.isPending || health.isLoading}>
            <KeyRound className="size-4" /> {signIn.isPending ? 'Waiting for wallet…' : 'Sign in to manage webhooks'}
          </button>
        </div>
      )}

      {token && (
        <div className="mt-5 grid gap-5 md:grid-cols-2 md:items-start">
          <div>
            <form onSubmit={submit}>
              <label htmlFor="wh-url" className="block text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
                Endpoint URL
              </label>
              <div className="field inner mt-2 flex items-center gap-2 rounded-2xl px-3">
                <input
                  id="wh-url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://your-server.com/duopay-webhook"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full bg-transparent py-3 text-sm outline-none"
                />
              </div>
              <button type="submit" className="btn btn-primary mt-3 w-full" disabled={!url.trim() || create.isPending}>
                {create.isPending ? 'Adding…' : 'Add endpoint'}
              </button>
            </form>

            {reveal && (
              <div className="mt-4 rounded-2xl p-4 text-xs" style={{ background: 'var(--warn-bg)', color: 'var(--ink)', border: '1px solid var(--border)' }} role="status">
                <p className="font-semibold">Save your signing secret now. It is shown only once.</p>
                <p className="mono mt-2 break-all">{reveal.secret}</p>
                <div className="mt-3 flex gap-2">
                  <button className="btn btn-ghost max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => void copySecret()}>
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? 'Copied' : 'Copy secret'}
                  </button>
                  <button className="btn max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => setReveal(undefined)}>
                    I saved it
                  </button>
                </div>
              </div>
            )}

            <ul className="mt-4 space-y-2">
              {(endpoints.data?.endpoints ?? []).map((endpoint) => (
                <li key={endpoint.id} className="inner rounded-2xl p-3">
                  <p className="mono break-all text-xs font-semibold">{endpoint.url}</p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
                    Secret {endpoint.secretPreview} · added {iso(endpoint.createdAt)}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button className="btn btn-ghost max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" onClick={() => test.mutate(endpoint.id)} disabled={test.isPending}>
                      <Send className="size-3.5" /> Send test
                    </button>
                    <button className="btn max-lg:!min-h-11 !min-h-9 !px-3.5 text-xs" style={{ color: 'var(--danger)' }} onClick={() => remove.mutate(endpoint.id)} disabled={remove.isPending}>
                      <Trash2 className="size-3.5" /> Remove
                    </button>
                  </div>
                </li>
              ))}
              {endpoints.isSuccess && endpoints.data.endpoints.length === 0 && (
                <li className="py-4 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  No endpoints yet. Add one to start receiving events.
                </li>
              )}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase" style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}>
              Recent deliveries
            </h3>
            <ul className="mt-2 max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {(deliveries.data?.deliveries ?? []).map((delivery) => (
                <DeliveryRow key={delivery.id} delivery={delivery} />
              ))}
              {deliveries.isSuccess && deliveries.data.deliveries.length === 0 && (
                <li className="py-4 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  Nothing delivered yet. Payments received after you add an endpoint appear here.
                </li>
              )}
            </ul>
          </div>
        </div>
      )}

      <details className="mt-5">
        <summary className="cursor-pointer text-sm font-semibold" style={{ color: 'var(--accent-hover)' }}>
          How to receive and verify webhooks
        </summary>
        <div className="mt-3 space-y-3 text-xs text-pretty" style={{ color: 'var(--muted)' }}>
          <p>
            Duopay sends a POST with a JSON body for each USDC transfer into your wallet, after the endpoint was added. Answer with any 2xx within 10 seconds. Failed deliveries retry up to 6 more times with growing delays. Delivery is at least once, so de-duplicate on the event id.
          </p>
          <pre className="inner mono overflow-x-auto rounded-2xl p-3 text-[11px] leading-relaxed">{SAMPLE_PAYLOAD}</pre>
          <pre className="inner mono overflow-x-auto rounded-2xl p-3 text-[11px] leading-relaxed">{VERIFY_SNIPPET}</pre>
        </div>
      </details>
    </section>
  )
}
