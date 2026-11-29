import type { ReactNode } from 'react'
import { ConnectKitProvider } from 'connectkit'
import { useTheme } from '@/lib/theme'
import { TARGET_CHAIN_ID } from '@/lib/network'

export function ThemedConnectKit({ children }: { children: ReactNode }) {
  const [theme] = useTheme()
  return (
    <ConnectKitProvider
      mode={theme}
      options={{ hideNoWalletCTA: false, initialChainId: TARGET_CHAIN_ID }}
      customTheme={{ '--ck-font-family': "'DM Sans', sans-serif", '--ck-border-radius': '20px' }}
    >
      {children}
    </ConnectKitProvider>
  )
}
