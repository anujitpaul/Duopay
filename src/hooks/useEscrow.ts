import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { useAccount, usePublicClient, useReadContract, useReadContracts, useWriteContract } from 'wagmi'
import { escrowAbi } from '@/lib/escrowAbi'
import { ESCROW_ADDRESS, STATUS_NAMES, type ListingView, type OrderView } from '@/lib/escrow'
import { TARGET_CHAIN_ID } from '@/lib/network'
import { parseTxError } from '@/lib/errors'

interface RawListing {
  seller: `0x${string}`
  arbiter: `0x${string}`
  price: bigint
  active: boolean
  title: string
  description: string
}
interface RawOrder {
  listingId: bigint
  buyer: `0x${string}`
  seller: `0x${string}`
  arbiter: `0x${string}`
  amount: bigint
  status: number
  fundedAt: number
  deliveredAt: number
  disputedAt: number
}

const MAX_LISTINGS = 50
const MAX_ORDERS = 100

const latestIds = (count: number, max: number) => {
  const ids: bigint[] = []
  for (let id = count; id >= 1 && ids.length < max; id -= 1) ids.push(BigInt(id))
  return ids
}

export function useListings() {
  const count = useReadContract({
    address: ESCROW_ADDRESS,
    abi: escrowAbi,
    functionName: 'listingCount',
    chainId: TARGET_CHAIN_ID,
    query: { enabled: Boolean(ESCROW_ADDRESS), refetchInterval: 15_000 },
  })
  const ids = latestIds(Number(count.data ?? 0n), MAX_LISTINGS)
  const rows = useReadContracts({
    contracts: ids.map((id) => ({ address: ESCROW_ADDRESS, abi: escrowAbi, functionName: 'getListing', args: [id], chainId: TARGET_CHAIN_ID }) as const),
    query: { enabled: ESCROW_ADDRESS !== undefined && ids.length > 0, refetchInterval: 15_000 },
  })

  const listings: ListingView[] = (rows.data ?? []).flatMap((row, i) =>
    row.status === 'success' ? [{ id: ids[i], ...(row.result as RawListing) } satisfies ListingView] : [],
  )
  return {
    listings,
    isLoading: count.isLoading || (ids.length > 0 && rows.isLoading),
    isError: count.isError || rows.isError,
    total: Number(count.data ?? 0n),
  }
}

export function useMyOrders() {
  const { address } = useAccount()
  const count = useReadContract({
    address: ESCROW_ADDRESS,
    abi: escrowAbi,
    functionName: 'orderCount',
    chainId: TARGET_CHAIN_ID,
    query: { enabled: Boolean(ESCROW_ADDRESS && address), refetchInterval: 15_000 },
  })
  const ids = latestIds(Number(count.data ?? 0n), MAX_ORDERS)
  const rows = useReadContracts({
    contracts: ids.map((id) => ({ address: ESCROW_ADDRESS, abi: escrowAbi, functionName: 'getOrder', args: [id], chainId: TARGET_CHAIN_ID }) as const),
    query: { enabled: ESCROW_ADDRESS !== undefined && Boolean(address) && ids.length > 0, refetchInterval: 15_000 },
  })

  const me = address?.toLowerCase()
  const orders: OrderView[] = (rows.data ?? []).flatMap((row, i) => {
    if (row.status !== 'success') return []
    const o = row.result as RawOrder
    const mine = [o.buyer, o.seller, o.arbiter].some((party) => party.toLowerCase() === me)
    if (!mine) return []
    return [
      {
        id: ids[i],
        listingId: o.listingId,
        buyer: o.buyer,
        seller: o.seller,
        arbiter: o.arbiter,
        amount: BigInt(o.amount),
        status: STATUS_NAMES[o.status] ?? 'None',
        fundedAt: Number(o.fundedAt),
        deliveredAt: Number(o.deliveredAt),
        disputedAt: Number(o.disputedAt),
      },
    ]
  })
  return { orders, isLoading: count.isLoading || (ids.length > 0 && rows.isLoading), isError: count.isError || rows.isError }
}

export function useCredit() {
  const { address } = useAccount()
  return useReadContract({
    address: ESCROW_ADDRESS,
    abi: escrowAbi,
    functionName: 'credit',
    args: address ? [address] : undefined,
    chainId: TARGET_CHAIN_ID,
    query: { enabled: Boolean(ESCROW_ADDRESS && address), refetchInterval: 20_000 },
  })
}

/** Current time in seconds, refreshed so countdowns and unlocked actions stay accurate. */
export function useNow(): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 20_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/**
 * Runs one write at a time: sends it, waits for the receipt, and only reports success when the
 * receipt says so. A second click while one is in flight is ignored.
 */
export function useEscrowTx() {
  const queryClient = useQueryClient()
  const client = usePublicClient({ chainId: TARGET_CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const [busy, setBusy] = useState<string>()
  const lock = useRef(false)

  const run = async (key: string, label: string, send: () => Promise<`0x${string}`>): Promise<boolean> => {
    if (lock.current || !client) return false
    lock.current = true
    setBusy(key)
    let toastId: string | number | undefined
    try {
      const hash = await send()
      toastId = toast.loading(`${label}: confirming on Arc…`)
      const receipt = await client.waitForTransactionReceipt({ hash })
      toast.dismiss(toastId)
      if (receipt.status !== 'success') {
        toast.error(`${label} failed. Nothing changed.`)
        return false
      }
      toast.success(`${label}: confirmed`)
      void queryClient.invalidateQueries({ queryKey: ['readContract'] })
      void queryClient.invalidateQueries({ queryKey: ['readContracts'] })
      return true
    } catch (error) {
      if (toastId !== undefined) toast.dismiss(toastId)
      const parsed = parseTxError(error)
      if (!parsed.cancelled) toast.error(parsed.message)
      return false
    } finally {
      lock.current = false
      setBusy(undefined)
    }
  }

  return { run, busy, write: writeContractAsync }
}
