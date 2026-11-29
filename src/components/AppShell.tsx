import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useDisconnect, useAccount } from 'wagmi'
import { LogOut, Menu, MoreHorizontal, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { Logo, LogoMark } from './Logo'
import { NetworkPill, ThemeToggle, WalletButton } from './Header'
import { BOTTOM_NAV, NAV_GROUPS, VIEW_TITLE, type View } from '@/lib/nav'

const COLLAPSE_KEY = 'duopay-sidebar-collapsed'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

interface NavProps {
  view: View
  onChange: (view: View) => void
}

function NavGroups({ view, onChange, collapsed = false }: NavProps & { collapsed?: boolean }) {
  return (
    <nav aria-label="Primary" className="grid gap-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="grid gap-1">
          {collapsed ? (
            <div className="mx-3 mb-1 h-px" style={{ background: 'var(--border)' }} aria-hidden="true" />
          ) : (
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                className={`nav-item ${collapsed ? 'justify-center !px-0' : ''}`}
                aria-current={view === item.id ? 'page' : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
                onClick={() => onChange(item.id)}
              >
                <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function Sidebar({ view, onChange, collapsed, onToggle }: NavProps & { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      className={`card fixed inset-y-0 left-0 z-30 hidden flex-col !rounded-none !border-y-0 !border-l-0 transition-[width] duration-200 lg:flex ${collapsed ? 'w-[84px]' : 'w-64'}`}
      aria-label="Sidebar"
    >
      <div className={`flex h-[72px] shrink-0 items-center ${collapsed ? 'justify-center' : 'px-5'}`}>
        <button onClick={() => onChange('home')} aria-label="Duopay home" className="flex min-h-11 items-center rounded-xl">
          {collapsed ? <LogoMark /> : <Logo />}
        </button>
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto pb-4 ${collapsed ? 'px-3' : 'px-3'}`}>
        <NavGroups view={view} onChange={onChange} collapsed={collapsed} />
      </div>
      <div className="shrink-0 border-t p-3" style={{ borderColor: 'var(--border)' }}>
        <button
          className={`nav-item ${collapsed ? 'justify-center !px-0' : ''}`}
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  )
}

function Drawer({ open, onClose, view, onChange }: NavProps & { open: boolean; onClose: () => void }) {
  const { isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[min(86vw,320px)] flex-col"
            style={{ background: 'var(--bg)', borderRight: '1px solid var(--border)', paddingTop: 'env(safe-area-inset-top)' }}
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <div className="flex h-16 shrink-0 items-center justify-between px-4">
              <Logo />
              <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="Close menu">
                <X className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
              <div className="px-1 pb-4">
                <NetworkPill />
              </div>
              <NavGroups
                view={view}
                onChange={(next) => {
                  onChange(next)
                  onClose()
                }}
              />
            </div>
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-t px-4 py-3"
              style={{ borderColor: 'var(--border)', paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
            >
              <ThemeToggle />
              {isConnected && (
                <button className="btn btn-ghost !min-h-11" onClick={() => disconnect()}>
                  <LogOut className="size-4" /> Disconnect
                </button>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function BottomNav({ view, onChange, onMore }: NavProps & { onMore: () => void }) {
  const items = NAV_GROUPS.flatMap((group) => group.items).filter((item) => BOTTOM_NAV.includes(item.id))
  const moreActive = !BOTTOM_NAV.includes(view)
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t lg:hidden"
      style={{
        background: 'var(--surface-strong)',
        borderColor: 'var(--border)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <button key={item.id} className="bottom-item" aria-current={view === item.id ? 'page' : undefined} onClick={() => onChange(item.id)}>
              <Icon className="size-5" aria-hidden="true" />
              <span>{item.label === 'Dashboard' ? 'Home' : item.label}</span>
            </button>
          )
        })}
        <button className="bottom-item" aria-current={moreActive ? 'page' : undefined} onClick={onMore} aria-haspopup="dialog">
          <MoreHorizontal className="size-5" aria-hidden="true" />
          <span>More</span>
        </button>
      </div>
    </nav>
  )
}

export function AppShell({ view, onChange, children }: NavProps & { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, current ? '0' : '1')
      } catch {
        // preference simply won't persist
      }
      return !current
    })
  }

  const closeDrawer = () => setDrawerOpen(false)

  return (
    <div className="min-h-dvh">
      <Sidebar view={view} onChange={onChange} collapsed={collapsed} onToggle={toggleCollapsed} />

      <div className={`min-w-0 transition-[padding] duration-200 ${collapsed ? 'lg:pl-[84px]' : 'lg:pl-64'}`}>
        {/* Phones and tablets: compact top bar. */}
        <header
          className="sticky top-0 z-30 border-b lg:hidden"
          style={{
            background: 'var(--surface-strong)',
            borderColor: 'var(--border)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            paddingTop: 'env(safe-area-inset-top)',
          }}
        >
          <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-2 px-3 sm:px-6">
            <button className="icon-btn shrink-0" onClick={() => setDrawerOpen(true)} aria-label="Open menu" aria-haspopup="dialog">
              <Menu className="size-4" />
            </button>
            <button onClick={() => onChange('home')} aria-label="Duopay home" className="flex min-h-11 min-w-11 items-center rounded-xl">
              <span className="min-[380px]:hidden">
                <LogoMark size={32} />
              </span>
              <span className="hidden min-[380px]:block">
                <Logo />
              </span>
            </button>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="hidden sm:block">
                <NetworkPill />
              </div>
              <div className="hidden sm:block">
                <ThemeToggle />
              </div>
              <WalletButton compact />
            </div>
          </div>
        </header>

        {/* Desktop: page title bar. */}
        <header className="sticky top-0 z-20 hidden h-[72px] items-center justify-between gap-4 px-8 lg:flex" style={{ background: 'color-mix(in srgb, var(--bg) 82%, transparent)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)' }}>
          <p className="display text-lg font-semibold">{VIEW_TITLE[view]}</p>
          <div className="flex items-center gap-2">
            <NetworkPill />
            <ThemeToggle />
            <WalletButton />
          </div>
        </header>

        <div className="mx-auto w-full max-w-[1200px] px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-2 2xl:max-w-[1360px]">{children}</div>
      </div>

      <BottomNav view={view} onChange={onChange} onMore={() => setDrawerOpen(true)} />
      <Drawer open={drawerOpen} onClose={closeDrawer} view={view} onChange={onChange} />
    </div>
  )
}
