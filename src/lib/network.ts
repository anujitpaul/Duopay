import { arcTestnet } from 'viem/chains'
import { getUsdc, requireChain, buildTxExplorerUrl, buildAddressExplorerUrl } from '@/onchain-facts'

/** The one chain Duopay runs on. Every other module reads the chain from here. */
export const TARGET_CHAIN = arcTestnet
export const TARGET_CHAIN_ID = arcTestnet.id

const chainFact = requireChain(TARGET_CHAIN_ID)
const usdcFact = getUsdc(TARGET_CHAIN_ID)
if (!usdcFact) throw new Error(`USDC is not available on chain ${TARGET_CHAIN_ID}`)

export const NETWORK_NAME = chainFact.name
export const IS_TESTNET = chainFact.isTestnet
export const EXPLORER_BASE = chainFact.explorerBase
export const USDC_ADDRESS = usdcFact.address as `0x${string}`
export const USDC_DECIMALS_VIEW = usdcFact.decimals

export const txUrl = (hash: string) => buildTxExplorerUrl(TARGET_CHAIN_ID, hash)
export const addressUrl = (address: string) => buildAddressExplorerUrl(TARGET_CHAIN_ID, address)
