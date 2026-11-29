import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'duopay-theme'
const listeners = new Set<() => void>()

function readInitial(): Theme {
  try {
    const stored = localStorage.getItem(KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // storage unavailable; fall through to system preference
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

let current: Theme = readInitial()
document.documentElement.setAttribute('data-theme', current)

export function setTheme(next: Theme) {
  current = next
  document.documentElement.setAttribute('data-theme', next)
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // preference simply won't persist
  }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(subscribe, () => current)
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')]
}
