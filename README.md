# Duopay

Send. Receive. Simple. Duopay is a minimal USDC payment app: send USDC, receive USDC with a QR code, see your verified transfer history, ask the built-in payment assistant for help, and get paid as a merchant with shareable payment links and QR codes, split one payment between several recipients, and send signed payment webhooks to a merchant's server. It currently runs on Arc Testnet.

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
- `WEBHOOK_PORT`: optional. Port of the webhook service. Defaults to 3001.
- `WEBHOOK_DATA_FILE`: optional. Where the webhook service keeps endpoints and delivery logs. Defaults to `server/data/state.json`, which holds signing secrets and is git-ignored.
- `RPC_URL_Arc_Testnet`: optional. RPC URL the webhook service reads Arc from. Use your own provider URL when deploying. Without it the service falls back to the public RPC and may be rate limited.
- `WEBHOOK_ALLOW_PRIVATE`: development only. Set to `1` to allow webhooks to localhost and private addresses. Never set it in production.

## Webhooks

Merchants sign in with their wallet, add an HTTPS endpoint, and receive a signed `payment.received` event for each USDC transfer into their wallet after the endpoint was added. Requests carry a `Duopay-Signature` header (`t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`). Delivery is at least once, retried with growing delays, so receivers should de-duplicate on the event id. The webhook service needs a long-running server; a static deploy of the web app alone cannot run it.
