import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { TARGET_CHAIN_ID, USDC_ADDRESS } from '@/lib/network'

/**
 * The single USDC balance, read from the 6-decimal ERC-20 view. On Arc the native
 * gas balance is the same pool, so it is never read or shown separately.
 */
export function useUsdcBalance() {
  const { address } = useAccount()
  const query = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: TARGET_CHAIN_ID,
    query: { enabled: Boolean(address), refetchInterval: 15_000 },
  })

  const amount = query.data !== undefined ? Amount.fromRaw(query.data, usdcDecimalsFor(TARGET_CHAIN_ID)) : undefined

  return {
    amount,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  }
}
