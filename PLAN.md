# One-Click Sweeper — Phased Implementation Plan

**One-Click Sweeper** is a 100% client-side, MIT-licensed, bilingual (Arabic RTL & English LTR) EVM HD wallet sweeper designed as an independent sibling tool to [`One-Click-Key`](https://github.com/mrbillionaire77/One-Click-Key). It consolidates ERC-20 tokens (USDT, USDC, custom ERC-20) and native balances (BNB, ETH, custom native gas tokens) from HD-derived sub-addresses (`m/44'/60'/0'/0/i`) into a single cold treasury address.

---

## Approved Architectural Decisions & Mandatory Safeguards

1. **Strict HTTPS-Only RPC CSP**: `default-src 'self'`, `script-src 'self'`, `worker-src 'self'`, `manifest-src 'self'`, `font-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src 'self' https:`. `frame-ancestors 'none'` is enforced strictly via HTTP headers in `public/_headers` (Cloudflare Pages) and omitted from the `<meta http-equiv="Content-Security-Policy">` tag in `index.html` to prevent browser console warnings on GitHub Pages.
2. **Sibling Visual Design System**: Mirrors `One-Click-Key`'s Deep Obsidian (`#0D0D0D` / `#161616`), Crisp Off-White (`#F7F5F2`), and Warm Espresso/Bronze (`#8B5E3C` / `#A47148`) tokens with locally bundled `@fontsource` typography (`Plus Jakarta Sans`, `IBM Plex Sans Arabic`, `JetBrains Mono`) and instant `0ms` Dark/Light theme switching.
3. **Auto Gas Funding + Testnet Sandbox**: Automatically tops up only the missing native gas delta from Index 0 or a dedicated gas-funder private key, alongside real Testnet Sandbox presets (`Base Sepolia` / `BSC Testnet`) for rehearsing live sweeps with free faucet tokens.
4. **Hybrid Zero-Secret Batch Recovery**: Auto-saves public-only checkpoints (`index`, `address`, `txHash`, `status`, timestamps) to `localStorage` and supports Zod-validated JSON export/import — never persisting mnemonics or private keys.
5. **Five Mandatory Technical Safeguards**:
   - **Index 0 Gas-Funder Guard**: When `gasFunderMode === 'index0'`, Index 0 is never self-funded and its native gas balance is never swept while other sub-addresses require funding; in ERC-20 mode, Index 0 sweeps its tokens only if sufficient gas remains for all required top-ups plus its own transfer.
   - **Strict `bigint` Math & Native Sweep Formula**: All Wei and token arithmetic uses `bigint` exclusively; decimal string formatting occurs only at UI/JSON boundaries. Native sweeps compute `sweepableAmount = max(0n, nativeBalance - maxTxFee)` where `maxTxFee` includes L1 data fee buffers on L2 chains (Base, Arbitrum).
   - **Pre-Flight Gas Funder Balance Check (Step 3)**: Queries and verifies `funderBalance >= totalGasTopUps + funderOwnGasFees` before unlocking Step 4 execution; blocks execution with an exact deficit readout if underfunded.
   - **Live `eth_chainId` RPC Assertion**: Calls `eth_chainId` before scanning (Step 2) and before execution (Step 4) in Live mode, aborting immediately if the RPC chain ID does not strictly match the selected network.
   - **Clean Meta CSP for GitHub Pages**: `frame-ancestors 'none'` lives exclusively in `public/_headers` and is omitted from `<meta>` CSP in `index.html`.

---

## Phased Delivery Roadmap

### Phase 0 — Reference Audit & Standards Research (Completed)
- Audited `mrbillionaire77/One-Click-Key` folder structure, design tokens, worker controller, `#/docs` isolation, PWA `registerType: 'prompt'`, GitHub Actions workflow, and Cloudflare `_headers`.
- Verified stable Cure53-audited `@scure/bip32` + `@scure/bip39` (English wordlist only), `viem` v2 (EIP-155, EIP-1559, Multicall3 at `0xcA11bde05977b3631167028862bE2a173976CA11`), verified USDT/USDC contract addresses & decimals on BSC (18), Base (6), and Arbitrum One (6), and L2 fee-buffer considerations.

### Phase 1 — Living Documentation & Supply-Chain Foundation
- Install vetted minimal dependencies (`viem`, `@scure/bip32`, `@scure/bip39`, `zod`, `clsx`, `tailwind-merge`, `@fontsource/*`, `vite-plugin-pwa`, `vitest`).
- Publish `PLAN.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DOCS_SPEC.md`, `README.md`, `DEPLOY.md`, `CONTRIBUTING.md`, and `LICENSE` (MIT).

### Phase 2 — Isolated Crypto & EVM Engine (`src/crypto/`, `src/schemas/`, `src/lib/`)
- Define strict Zod schemas for network configs, custom HTTPS RPC URLs, EIP-55 addresses, BIP-39 mnemonics, dust/gas guards, and resumable batch checkpoints.
- Implement pure `bigint` math utilities (dust evaluation, gas-to-balance ratio, native `nativeBalance - maxTxFee`, Index 0 funder guard, pre-flight funder sufficiency check).
- Build dedicated Web Worker (bundled as a self-contained classic IIFE) (`sweeper.worker.ts`), typed RPC bridge (`worker-types.ts`, `worker-controller.ts`), React lifecycle hook (`useSweeperWorker.ts`), Multicall3 batch scanner with fallback & exponential backoff, EIP-155 signing with immediate `Uint8Array.fill(0)` memory zeroing, `eth_chainId` assertion, and verified Testnet Sandbox (`Base Sepolia` / `BSC Testnet`) support.

### Phase 3 — Bilingual 4-Step Responsive Wizard (`src/features/wizard/`, `src/i18n/`, `src/components/`)
- Build typed English LTR + Arabic RTL dictionary (`src/i18n/`) with smooth language-switch overlay and strict `dir="ltr"` + `[unicode-bidi:isolate]` BiDi protection on all addresses, hashes, paths, and numbers.
- Implement Top Bar, Desktop Step Rail, compact Mobile Step Bar (`<= 15%` sticky cap), Step 1 (Setup + Resume Import + Mainnet/Testnet Sandbox selector), Step 2 (Scan & Select responsive desktop table / mobile cards + real-time dust/Gwei/ratio sliders), Step 3 (Preview & Verify + Live Gas Funder Balance Pre-Flight Gate), and Step 4 (Live Resumable State Machine + JSON Export + Wipe Memory & Reset + opt-in active clipboard clear + `beforeunload` leave guard).

### Phase 4 — Isolated Interactive Beginner's Guide (`src/features/docs/`)
- Build lazy-loaded `#/docs` shell (`React.lazy`) completely decoupled from the crypto worker.
- Deliver 4 interactive bilingual lessons with static demo fixtures: HD Wallets & Derivation, Gas Funding & L2 Fees, Dust Protection & Negative-ROI Guards, and Safe Sweeping & Memory Wipe.

### Phase 5 — PWA, SEO Hardening & Dual Deployment
- Configure `vite-plugin-pwa` with `registerType: 'prompt'`, explicit registration in `src/main.tsx`, in-app `PWAInstallButton`, and `PWAUpdateBanner` (suppressed during active sweep sessions).
- Generate local SVG + PNG PWA icons (`192x192`, `512x512`, maskable `512x512`, `apple-touch-icon.png`).
- Harden SEO with bilingual meta tags, Open Graph/Twitter cards, `WebApplication` JSON-LD, `public/robots.txt`, and `public/sitemap.xml` with zero external CDNs.
- Add `.github/workflows/deploy.yml` (dynamic `VITE_BASE_PATH`, automated verification gates) and `public/_headers` (Cloudflare Pages).

### Phase 6 — Automated Quality Gates & Independent Self-Review
Every phase and final release must pass:
- [x] `npm run typecheck` — zero TypeScript errors
- [x] `npm run lint` — zero static lint or security-policy violations
- [x] `npm run test` — full Vitest suite (schemas, `bigint` sweep math, Index 0 guard, pre-flight funder check, worker lifecycle & zeroing, batch checkpoint recovery, isolated `#/docs` smoke checks)
- [x] `npm run build` — clean production Vite + PWA bundle with verified asset paths
- [x] `npm audit` (read-only lockfile check) — zero unresolved high/critical advisories
- [x] Mobile (375px) & Desktop (1440px) RTL/LTR visual & interactive review
- [x] Living documentation audit against actual commands, headers, and code
