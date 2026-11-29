import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bot,
  Briefcase,
  FileText,
  History,
  LayoutDashboard,
  Network,
  Settings,
  Split,
  Store,
  type LucideIcon,
} from 'lucide-react'

export type View =
  | 'home'
  | 'send'
  | 'receive'
  | 'history'
  | 'assistant'
  | 'merchant'
  | 'splitter'
  | 'marketplace'
  | 'bridge'
  | 'swap'
  | 'invoices'
  | 'settings'

export interface NavItem {
  id: View
  label: string
  icon: LucideIcon
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'assistant', label: 'Assistant', icon: Bot },
    ],
  },
  {
    label: 'Payments',
    items: [
      { id: 'send', label: 'Send', icon: ArrowUpRight },
      { id: 'receive', label: 'Receive', icon: ArrowDownLeft },
      { id: 'history', label: 'History', icon: History },
      { id: 'splitter', label: 'Splitter', icon: Split },
    ],
  },
  {
    label: 'Finance',
    items: [
      { id: 'swap', label: 'Swap', icon: ArrowLeftRight },
      { id: 'bridge', label: 'Bridge', icon: Network },
    ],
  },
  {
    label: 'Business',
    items: [
      { id: 'merchant', label: 'Merchant', icon: Briefcase },
      { id: 'invoices', label: 'Invoices', icon: FileText },
      { id: 'marketplace', label: 'Marketplace', icon: Store },
    ],
  },
  {
    label: 'Account',
    items: [{ id: 'settings', label: 'Settings', icon: Settings }],
  },
]

/** The few destinations people use most, pinned to the bottom bar on phones. */
export const BOTTOM_NAV: View[] = ['home', 'send', 'receive', 'history']

export const VIEW_TITLE: Record<View, string> = Object.fromEntries(
  NAV_GROUPS.flatMap((group) => group.items.map((item) => [item.id, item.label])),
) as Record<View, string>
