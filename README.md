# Duopay

Send. Receive. Simple. Duopay is a minimal USDC payment app: send USDC, receive USDC with a QR code, and see your verified transfer history. It currently runs on Arc Testnet.

Built with [Arc Studio](https://studio.arc.io)

## Tech stack

React, TypeScript, Vite, Tailwind CSS, wagmi, viem, ConnectKit

## Development

Prerequisites: [Bun](https://bun.sh).

```bash
bun install
bun run dev
bun run check   # lint and typecheck
```

### Environment variables

- `VITE_WALLETCONNECT_PROJECT_ID`: optional. Public WalletConnect project id that enables WalletConnect wallets. Without it, browser wallets such as MetaMask still work.
- `RPC_PROXY_BASE_URL`, `RPC_PROXY_TOKEN`, `RPC_PROXY_CHAINS`: optional outside Arc Studio. Provisioned by Arc Studio for backend code; the app does not need them.
