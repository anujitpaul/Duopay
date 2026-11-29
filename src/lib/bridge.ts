import { arbitrumSepolia, arcTestnet, baseSepolia, sepolia } from 'viem/chains'
import { numberToHex, type Chain, type EIP1193Provider } from 'viem'
import { AppKit, type BridgeParams } from '@circle-fin/app-kit'
import { getChain, getUsdc } from '@/onchain-facts'

type KitChain = BridgeParams['from']['chain']

export interface BridgeChain {
  id: 5042002 | 11155111 | 84532 | 421614
  /** Name the bridge SDK uses for this chain. */
  kit: KitChain
  viem: Chain
}

/** Testnets only. Each one is a CCTP chain with USDC in the onchain facts. */
export const BRIDGE_CHAINS: readonly BridgeChain[] = [
  { id: arcTestnet.id, kit: 'Arc_Testnet', viem: arcTestnet },
  { id: sepolia.id, kit: 'Ethereum_Sepolia', viem: sepolia },
  { id: baseSepolia.id, kit: 'Base_Sepolia', viem: baseSepolia },
  { id: arbitrumSepolia.id, kit: 'Arbitrum_Sepolia', viem: arbitrumSepolia },
]

export const chainName = (id: number) => getChain(id)?.name ?? `Chain ${id}`
export const chainUsdc = (id: number) => getUsdc(id)?.address as `0x${string}` | undefined
export const chainExplorer = (id: number) => getChain(id)?.explorerBase

const isUnrecognizedChain = (error: unknown) => {
  const e = error as { code?: number; data?: { originalError?: { code?: number } } }
  return e?.code === 4902 || e?.data?.originalError?.code === 4902
}

/** A wallet that lacks the destination chain would fail after the burn, so a 4902 adds the chain and retries. */
export function withAddChainFallback(provider: EIP1193Provider, chains: readonly Chain[]): EIP1193Provider {
  const send = provider.request.bind(provider) as (args: { method: string; params?: unknown }) => Promise<unknown>
  const request = (async (args: { method: string; params?: unknown }) => {
    try {
      return await send(args)
    } catch (error) {
      if (args.method !== 'wallet_switchEthereumChain' || !isUnrecognizedChain(error)) throw error
      const [{ chainId }] = args.params as [{ chainId: string }]
      const chain = chains.find((entry) => entry.id === Number(chainId))
      if (!chain) throw error
      await send({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: numberToHex(chain.id),
            chainName: chain.name,
            nativeCurrency: chain.nativeCurrency,
            rpcUrls: [...chain.rpcUrls.default.http],
            blockExplorerUrls: chain.blockExplorers ? [chain.blockExplorers.default.url] : undefined,
          },
        ],
      })
      return send(args)
    }
  }) as EIP1193Provider['request']

  return new Proxy(provider, {
    get(target, prop) {
      if (prop === 'request') return request
      const value = Reflect.get(target, prop, target) as unknown
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value
    },
  })
}

export const appKit = new AppKit()

export interface BridgeEvent {
  method: string
  txHash?: string
  state?: string
}

const listeners = new Set<(event: BridgeEvent) => void>()

// One subscription for the whole app; panels add and remove their own listener.
appKit.on('*', (payload) => {
  const shaped = payload as unknown as { method?: string; values?: { txHash?: string; transactionHash?: string; state?: string } }
  if (!shaped.method?.startsWith('bridge.')) return
  const event = { method: shaped.method, txHash: shaped.values?.txHash ?? shaped.values?.transactionHash, state: shaped.values?.state }
  listeners.forEach((listener) => listener(event))
})

export function onBridgeEvent(listener: (event: BridgeEvent) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
