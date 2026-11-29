# Duopay

Send. Receive. Simple. Duopay is a minimal USDC payment app: send USDC, receive USDC with a QR code, see your verified transfer history, ask the built-in payment assistant for help, and get paid as a merchant with shareable payment links and QR codes, split one payment between several recipients, send signed payment webhooks to a merchant's server, and buy and sell with USDC held in escrow, see a dashboard of balance, activity and what needs your attention, bridge USDC between Arc and other testnets, swap USDC and EURC on Arc Testnet, create itemized invoices with a payment link and QR code that print to PDF, and manage appearance, wallet and saved data from a Settings page. The layout adapts from 320px phones (top bar, menu drawer and bottom navigation) to large desktops (collapsible sidebar). It currently runs on Arc Testnet.

Built with [Arc Studio](https://studio.arc.io)

## Tech stack

React, TypeScript, Vite, Tailwind CSS, wagmi, viem, ConnectKit

## Development

Prerequisites: [Bun](https://bun.sh).

```bash
bun install
bun run dev      # web app
bun run server   # webhook service (port 3001); the web app reaches it through the /api proxy
bun run check   # lint and typecheck
```

### Environment variables

- `VITE_WALLETCONNECT_PROJECT_ID`: optional. Public WalletConnect project id that enables WalletConnect wallets. Without it, browser wallets such as MetaMask still work.
- `RPC_PROXY_BASE_URL`, `RPC_PROXY_TOKEN`, `RPC_PROXY_CHAINS`: optional outside Arc Studio. Provisioned by Arc Studio for backend code; the app does not need them.
- `VITE_ESCROW_ADDRESS`: address of the deployed escrow contract on Arc Testnet. Public value. Without it the Marketplace tab shows a "not deployed" notice.
- `VITE_EURC_ADDRESS`: address of the EURC token on Arc Testnet (public value), used for the Swap tab's EURC balance.
- `WEBHOOK_PORT`: optional. Port of the webhook service. Defaults to 3001.
- `WEBHOOK_DATA_FILE`: optional. Where the webhook service keeps endpoints and delivery logs. Defaults to `server/data/state.json`, which holds signing secrets and is git-ignored.
- `RPC_URL_Arc_Testnet`: optional. RPC URL the webhook service reads Arc from. Use your own provider URL when deploying. Without it the service falls back to the public RPC and may be rate limited.
- `WEBHOOK_ALLOW_PRIVATE`: development only. Set to `1` to allow webhooks to localhost and private addresses. Never set it in production.

## Webhooks

Merchants sign in with their wallet, add an HTTPS endpoint, and receive a signed `payment.received` event for each USDC transfer into their wallet after the endpoint was added. Requests carry a `Duopay-Signature` header (`t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`). Delivery is at least once, retried with growing delays, so receivers should de-duplicate on the event id. The webhook service needs a long-running server; a static deploy of the web app alone cannot run it.

## Escrow marketplace

Sellers list items for a USDC price and name an arbiter. Buyers pay into the escrow contract. The seller marks the order delivered, then the buyer releases payment, or it releases automatically after a 3 day review window. The buyer can open a dispute during review (the arbiter decides the split), and can reclaim their USDC if nothing is delivered within 14 days. If the arbiter does not rule within 30 days, the buyer is refunded. The contract has no owner, admin or fees. Source: `contracts/DuopayEscrow.sol`.
