export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="12" style={{ fill: 'var(--accent)' }} />
      {/* send: arrow up-right */}
      <path
        d="M14 22.5 L22.5 14 M16.5 14 H22.5 V20"
        style={{ stroke: 'var(--accent-ink)' }}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* receive: arrow down-left */}
      <path
        d="M26 17.5 L17.5 26 M23.5 26 H17.5 V20"
        style={{ stroke: 'var(--accent-ink)', opacity: 0.55 }}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <span className="display text-xl font-bold" style={{ color: 'var(--ink)' }}>
        Duopay
      </span>
    </div>
  )
}
