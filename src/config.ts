/**
 * wagmi configuration for Duopay.
 * Built with Arc Studio — https://studio.arc.io
 */

import { http, createConfig } from 'wagmi'
import { arbitrumSepolia, arcTestnet, baseSepolia, sepolia } from 'viem/chains'
import { injected, walletConnect } from 'wagmi/connectors'
import { registerChain } from './tracing'
import { getChain } from './onchain-facts'

const arcRpc = getChain(arcTestnet.id)?.rpcUrls[0] ?? arcTestnet.rpcUrls.default.http[0]

// Pre-register chain RPC URLs so trace events show correct chain names immediately
registerChain(arcTestnet.id, arcRpc)

// WalletConnect needs a project id from cloud.walletconnect.com (public value).
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined

export const hasWalletConnect = Boolean(walletConnectProjectId)

// Other testnets are only used by the USDC bridge. Everything else stays on Arc Testnet.
const rpcFor = (id: number, fallback: string) => getChain(id)?.rpcUrls[0] ?? fallback

export const config = createConfig({
  chains: [arcTestnet, sepolia, baseSepolia, arbitrumSepolia],
  connectors: [
    injected(),
    ...(walletConnectProjectId ? [walletConnect({ projectId: walletConnectProjectId, showQrModal: false })] : []),
  ],
  transports: {
    [arcTestnet.id]: http(arcRpc),
    [sepolia.id]: http(rpcFor(sepolia.id, sepolia.rpcUrls.default.http[0])),
    [baseSepolia.id]: http(rpcFor(baseSepolia.id, baseSepolia.rpcUrls.default.http[0])),
    [arbitrumSepolia.id]: http(rpcFor(arbitrumSepolia.id, arbitrumSepolia.rpcUrls.default.http[0])),
  },
})
