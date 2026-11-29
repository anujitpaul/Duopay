import { createPublicClient, http } from 'viem'
import { arcTestnet } from 'viem/chains'
import { loadHistory } from '../src/hooks/useHistory'
const client = createPublicClient({ chain: arcTestnet, transport: http('https://rpc.testnet.arc.io') })
const items = await loadHistory(client as never, '0x7500A83DF2aF99B2755c47B6B321a8217d876a85')
console.log(items.length, items.slice(0,3).map(i => ({ t: i.type, cp: i.counterparty, a: i.amount.toString(), ts: i.timestamp, h: i.hash })))
