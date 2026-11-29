/**
 * wagmi configuration for Duopay.
 * Built with Arc Studio — https://studio.arc.io
 */

import { http, createConfig } from 'wagmi'
import { arcTestnet } from 'viem/chains'
import { injected, walletConnect } from 'wagmi/connectors'
import { registerChain } from './tracing'
import { getChain } from './onchain-facts'

const arcRpc = getChain(arcTestnet.id)?.rpcUrls[0] ?? arcTestnet.rpcUrls.default.http[0]

// Pre-register chain RPC URLs so trace events show correct chain names immediately
registerChain(arcTestnet.id, arcRpc)

// WalletConnect needs a project id from cloud.walletconnect.com (public value).
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined

export const hasWalletConnect = Boolean(walletConnectProjectId)

export const config = createConfig({
  chains: [arcTestnet],
  connectors: [
    injected(),
    ...(walletConnectProjectId ? [walletConnect({ projectId: walletConnectProjectId, showQrModal: false })] : []),
  ],
  transports: {
    [arcTestnet.id]: http(arcRpc),
  },
})
