import { createPublicClient, http, parseEventLogs, erc20Abi } from 'viem'
import { arcTestnet } from 'viem/chains'
const client = createPublicClient({ chain: arcTestnet, transport: http('https://rpc.testnet.arc.io') })
const rc = await client.getTransactionReceipt({ hash: '0xa2dd766374f365d75055431285a6a7767e7002dd3781f97bcc81491a0bb60005' })
console.log(rc.status, rc.logs.map(l => [l.address, l.topics[0], l.topics.length, l.data.slice(0,70)]))
console.log(parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', logs: rc.logs }).map(l => [l.address, l.args]))
