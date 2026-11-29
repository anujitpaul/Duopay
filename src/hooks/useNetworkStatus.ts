import { useAccount, useSwitchChain } from 'wagmi'
import { toast } from 'sonner'
import { TARGET_CHAIN_ID, NETWORK_NAME } from '@/lib/network'
import { parseTxError } from '@/lib/errors'

export function useNetworkStatus() {
  const { address, chainId, isConnected, isConnecting, isReconnecting } = useAccount()
  const { switchChainAsync, isPending } = useSwitchChain()

  const isWrongChain = isConnected && chainId !== TARGET_CHAIN_ID

  const switchToTarget = async () => {
    try {
      await switchChainAsync({ chainId: TARGET_CHAIN_ID })
    } catch (error) {
      const parsed = parseTxError(error)
      if (!parsed.cancelled) toast.error(`Could not switch to ${NETWORK_NAME}. Switch it in your wallet.`)
    }
  }

  return {
    address,
    isConnected,
    isConnecting: isConnecting || isReconnecting,
    isWrongChain,
    isSwitching: isPending,
    switchToTarget,
  }
}
