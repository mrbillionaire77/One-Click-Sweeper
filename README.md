# One-Click Sweeper

**100% client-side, open-source (MIT), bilingual (Arabic RTL & English LTR) EVM HD wallet sweeper** for safely consolidating ERC-20 tokens (`USDT`, `USDC`, or custom ERC-20) and native gas balances (`BNB`, `ETH`) from HD-derived sub-addresses (`m/44'/60'/0'/0/i`) into a single cold treasury address.

Built as an independent sibling project to [`One-Click-Key`](https://github.com/mrbillionaire77/One-Click-Key).

---

## Key Capabilities

- **100% Client-Side & Zero Server Trust**: All BIP-39 / BIP-32 HD derivation (`@scure/bip39`, `@scure/bip32`) and EIP-155 transaction signing (`viem`) execute inside a dedicated Web Worker (bundled as a self-contained classic IIFE). Mnemonics and private keys never leave your browser and are never written to `localStorage`, `sessionStorage`, IndexedDB, cookies, or logs.
- **Multi-Network EVM Support (Mainnet & Testnet Sandbox)**: Built-in verified Mainnet presets for **BNB Smart Chain** (`56`), **Base** (`8453`), and **Arbitrum One** (`42161`), real **Testnet Sandbox** presets for **Base Sepolia** (`84532`) and **BSC Testnet** (`97`) for rehearsing sweeps with a separate test wallet and free faucet tokens, plus validated **Custom HTTPS EVM RPC** support with live `eth_chainId` verification and automatic legacy `gasPrice` fallback on non-EIP-1559 RPCs.
- **Failure-Safe Multicall3 Batch Scanning**: Scans up to 200 derived sub-addresses per window using Multicall3 (`0xcA11bde05977b3631167028862bE2a173976CA11`) in throttled chunks of 25; any failed Multicall3 sub-call automatically triggers direct verified RPC fallback so throttling is never mistaken for a `$0` balance. For 50–200 address batches, paste a free personal HTTPS RPC URL (e.g., Alchemy, QuickNode, or Ankr) in Step 1 to avoid public RPC `429` rate limits.
- **Hardened Financial Safeguards**:
  - **Active Gas-Funder & Treasury Collision Guard**: Excludes the active gas funder address (whether Index 0 or a custom key) from native sweeps, never self-funds it, and blocks execution if Treasury equals the active gas funder.
  - **Strict `bigint` Arithmetic & Dynamic L2 Fees**: Exact Wei/token math throughout; native sweeps calculate `nativeBalance - maxTxFee` with live OP-Stack post-Fjord `GasPriceOracle.getL1FeeUpperBound` (Base / Base Sepolia) and `ArbGasInfo` (Arbitrum) L1-data fee estimation (with static fallback) and aligned `120%` top-up / `115%` ERC-20 gas limit buffers.
  - **Step 3 Pre-Flight Funder Check**: Verifies `funderBalance >= totalGasTopUps + funderOwnGasFees` and `MAX_GWEI` before unlocking execution.
  - **Dust, Negative-ROI & Self-Custody Guards**: Live-configurable `MIN_SWEEP_USD`, `MAX_GWEI` cap, `5%` gas-to-balance ratio guard, on-chain Chainlink USD reference feeds (over the user's configured RPC), existing sub-address gas pre-check, pre-funding ERC-20 revert abort, and clear bilingual warnings never to sweep directly to centralized exchange (CEX) deposit addresses.
- **Resumable Zero-Secret State & Testnet Sandbox**: Auto-saves public-only checkpoints (`index`, `address`, `status`, `txHash`) to `localStorage` with Zod `.strict()` JSON export/import and unconditional mempool-verified `gasTxHash`/`sweepTxHash` resume (preventing double-funding or duplicate sweeps). Switch to **Testnet** in Step 1 (`Base Sepolia` / `BSC Testnet`) with a separate test wallet to rehearse live end-to-end sweeps before touching mainnet funds.
- **Memory Wipe & Secret Lifecycle**: One-click **Wipe Memory & Reset** overwrites sensitive `Uint8Array` buffers (`fill(0)`), clears volatile React state, terminates the Web Worker, sanitizes worker error messages before `postMessage`, and supports opt-in active clipboard clearing.
- **Bilingual Arabic RTL & English LTR + Isolated Interactive Guide**: Full RTL/LTR experience with strict `dir="ltr"` BiDi isolation on hex addresses, hashes, paths, and numbers, lean `latin` + `arabic` `.woff2` local fonts, and a lazy-loaded `#/docs` 4-lesson beginner's guide powered exclusively by static demo data.
- **Isolated Offline `xpub` Generator & Extractor (`#/xpub`)**: Lazy-loaded, 100% offline tool running inside its own dedicated classic IIFE Web Worker (`0` outbound network requests, zero secret persistence, zero `xprv` export; shared shell UI preferences `one-click-sweeper:theme` / `one-click-sweeper:locale` and PWA static asset precaching remain strictly non-secret). Generates 12/24-word receiving HD wallets or extracts the Change-level `xpub` (`m/44'/60'/0'/0`, empty BIP-39 passphrase `""`), wipes BIP-32 private key buffers immediately before deriving `#0`–`#4` verification addresses purely from the public `xpub`, and provides explicit backend `deriveChild(i)` integration guidance.

---

## Quick Start

```bash
npm ci
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # TypeScript strict type verification
npm run lint        # Typecheck + static security & CSP policy audit
npm run test        # Vitest unit, math, schema, worker & docs test suite
npm run build       # Production Vite + PWA bundle
npm audit --omit=dev # Production runtime dependency audit (enforced in CI)
```

---

## Documentation

- [`PLAN.md`](./PLAN.md) — Phased roadmap, approved safeguards, and release checklist
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Web Worker trust boundary, `bigint` math invariants, and state machine
- [`SECURITY.md`](./SECURITY.md) — Threat model, CSP policy, wallet separation guide, and DevTools audit steps
- [`DOCS_SPEC.md`](./DOCS_SPEC.md) — Specification for the isolated bilingual `#/docs` beginner's walkthrough
- [`DEPLOY.md`](./DEPLOY.md) — GitHub Pages and Cloudflare Pages deployment guide
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — Contribution workflow and mandatory PR quality gates

---

## License

Released under the [MIT License](./LICENSE).
