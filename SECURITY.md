# Security Policy & Threat Model

## 1. Architectural Privacy Guarantees

**One-Click Sweeper** is engineered as a 100% client-side, zero-server-trust EVM utility:

- **Web Worker Cryptographic Isolation**: BIP-39 seed generation (`@scure/bip39`), BIP-32 HD derivation (`@scure/bip32`), and EIP-155 transaction signing (`viem`) execute exclusively inside a dedicated Web Worker (bundled as a self-contained classic IIFE) (`src/crypto/sweeper.worker.ts` → `src/crypto/worker-engine.ts`) isolated from the main UI thread.
- **Isolated Offline `xpub` Tool (`#/xpub`)**: Runs inside a completely separate lazy-loaded bundle and dedicated classic IIFE Web Worker (`src/features/xpub/xpub.worker.ts`) with **0 outbound network requests**, **zero storage writes inside `#/xpub`**, and **strictly public Change-level `xpub` (`m/44'/60'/0'/0`) export only** (never `xprv`, empty BIP-39 passphrase `""`, backends derive via `deriveChild(i)`). In Phase 1, the seed buffer (`seed.fill(0)`) and `@scure/bip32` internal `_privateKey` fields (`root.wipePrivateData()`, `changeNode.wipePrivateData()`) are zeroed in a `finally` block before Phase 2 derives `#0`–`#4` preview addresses strictly from `HDKey.fromExtendedKey(xpub).deriveChild(i)` using pure `bigint` secp256k1 decompression and `publicKeyToAddress` (zero `privateKeyToAccount` usage). Switching modes, wiping, or unmounting clears sensitive UI state and sends an acknowledged `WIPE` → `WIPED` handshake (with a bounded timeout fallback) before calling `worker.terminate()`. Create Mode omits any Copy Mnemonic button, and Extract Mode clears raw textarea input immediately after extraction.
- **Immediate Memory Zeroing (`Uint8Array.fill(0)` & `wipePrivateData()`)**: Derived child private key buffers are overwritten with zeros immediately inside `finally` blocks after each transaction signature. Master seed buffers, `@scure/bip32` `_privateKey` buffers (via `wipePrivateData()`), and optional gas-funder private key buffers are overwritten with zeros on **Wipe Memory & Reset**, session cancellation, or worker termination.
  - *Honest JavaScript, DOM & OS Boundary*: While every `Uint8Array` seed/key buffer and `@scure/bip32` `_privateKey` is deterministically zeroed, `@scure/bip32`'s internal `_chainCode` is not cleared by `wipePrivateData()` and relies on JS GC / worker `terminate()`. Likewise, JavaScript strings transiently created by `bytesToHex()` (when instantiating `viem`'s `PrivateKeyAccount` inside the sweeper worker) and main-thread React state / DOM elements during Step 1 mnemonic entry, `#/xpub` Extract textarea input, and `#/xpub` Create-mode word display are immutable JS strings / DOM nodes until state clearing and GC reclamation (migrating Step 1 secret inputs to uncontrolled refs is tracked as `H-01` for `v1.3.0`). Web applications also cannot lock OS swap pages (`mlock`). Always operate on a clean, malware-free device and close the browser tab after wiping.
- **Error Boundary Sanitization**: All worker error strings pass through `sanitizeErrorMessage()` (sweeper) or `sanitizeXpubErrorMessage()` (`src/features/xpub/xpub-errors.ts`, dependency-free so the main-thread controller never imports crypto libraries) before `postMessage`, redacting any `0x`-prefixed or bare 64-character hex sequences and `xprv` tokens while bounding message length so sensitive material cannot leak into UI alerts or logs.
- **Zero Persistent Secret Storage (vs. Non-Secret App Preferences)**: Mnemonics, seeds, and private keys are **never** written to `localStorage`, `sessionStorage`, IndexedDB, cookies, URL hashes, or `console.log`. The only `localStorage` keys written by the application are strictly non-secret: shared shell UI preferences (`one-click-sweeper:theme`, `one-click-sweeper:locale`) and resumable wizard checkpoints containing public blockchain metadata only (`one-click-sweeper:batch:v1`: `index`, `address`, `status`, `amountRaw`, `gasTxHash`, `sweepTxHash`). `#/xpub` itself performs zero storage reads or writes.
- **Strict Replay & Chain Verification**: Every transaction enforces EIP-155 `chainId` signing (supporting both EIP-1559 and legacy `gasPrice` RPCs), and the worker verifies `eth_chainId` directly against the live RPC endpoint before scanning, checking funder balances, or signing.
- **Zero External CDNs, Trackers, or Oracles**: All JavaScript dependencies and strictly scoped `latin` + `arabic` `.woff2` fonts (`Plus Jakarta Sans`, `IBM Plex Sans Arabic`, `JetBrains Mono`) are bundled locally via `npm`. The PWA service worker precaches only these static same-origin app assets for offline loading (`registerType: 'prompt'` prevents unexpected mid-sweep reloads); `runtimeCaching: []` specifically disables runtime Workbox caching of network/HTTPS JSON-RPC calls.

---

## 2. Threat Model

| Threat Vector | Mitigation |
| :--- | :--- |
| **Compromised CDN / Third-Party Script** | Zero external CDNs; strict `script-src 'self'` and `worker-src 'self'` CSP blocks all remote/inline scripts. |
| **Wrong-Chain Replay / Misconfigured Custom RPC** | Live `eth_chainId` RPC assertion before scanning, pre-flight check, and signing; EIP-155 `chainId` baked into every signature. |
| **Accidental Draining of Active Gas Funder / Self-Sweep** | Active gas funder address (`index0` or `customKey`) is unconditionally excluded from native sweeps and never self-funded; execution is blocked if `treasuryAddress === funderAddress`. |
| **Mid-Batch Partial Funding / Double-Funding / Duplicate Sweep** | Pre-flight funder balance gate (`funderBalance >= totalGasTopUps + funderOwnGasFees`) plus resumable state machine that unconditionally verifies `getTransactionReceipt` **and** mempool `getTransaction` whenever a `gasTxHash` or `sweepTxHash` is present (including `FAILED` retries) before ever broadcasting again, plus pending-nonce reconciliation after errors. |
| **RPC Throttling Mistaken for `$0` Balance** | Multicall3 inspects every sub-call status; any `status !== 'success'` triggers direct verified RPC fallback instead of silently returning `0n`. |
| **Insufficient Funds / Reverting ERC-20 Gas Stranding (L1/L2)** | Strict `bigint` arithmetic computing `nativeBalance - maxTxFee` with live OP-Stack post-Fjord `GasPriceOracle.getL1FeeUpperBound` (Base / Base Sepolia) / `ArbGasInfo` (Arbitrum) L1-data fee estimation (with static fallback), Phase A pre-funding contract revert abort, and Phase A `120%` ceiling top-up buffer strictly `>=` Phase B `115%` ERC-20 gas limit multiplier. |
| **Negative-ROI Dust Drain** | Multi-layer guard (`MIN_SWEEP_USD`, `MAX_GWEI`, and `MAX_GAS_RATIO` default `5%`) plus existing sub-address gas pre-check. |
| **CEX AML / Compliance Deposit Freeze** | Prominent bilingual (EN + AR) self-custody warnings in Step 1, Step 3, and `#/docs` Lesson 4 instructing users never to sweep directly to centralized exchange deposit addresses. |
| **UI Clickjacking / Iframe Framing** | `frame-ancestors 'none'` and `X-Frame-Options: DENY` enforced on Cloudflare Pages (`public/_headers`). |
| **Malicious / Tampered Batch JSON Import** | Strict Zod `.strict()` schema validation rejecting invalid addresses, out-of-range indices, unknown statuses, or smuggled secret fields. |
| **Accidental Tab Close Mid-Sweep** | Active `beforeunload` warning and hash-route navigation guard while secrets or in-flight sweeps are active. |
| **Clipboard Residue** | Opt-in unchecked-by-default "Also clear active clipboard" checkbox inside **Wipe Memory & Reset** (`navigator.clipboard.writeText('')` synchronously on user click only). |

---

## 3. Supply-Chain Policy & Audit Status

- Only minimal, independently audited, widely adopted packages are allowed in the cryptographic path:
  - `@scure/bip32` & `@scure/bip39` (Cure53-audited, minimal `@noble/*` primitives, English wordlist imported explicitly).
  - `viem` (tree-shakeable TypeScript EVM library; full client/signing code isolated in the Web Worker).
  - `zod` (strict runtime boundary validation).
- No obfuscated code, no unverified post-install scripts, no analytics SDKs, no remote fonts, and zero server-side runtime dependencies.
- Every release and CI deployment pins all GitHub Actions to verified 40-character commit SHAs and runs `npm audit --omit=dev` (production runtime dependencies), `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`.
- **Known Build-Time-Only Dev Advisories (`npm audit`)**: Zero critical, zero high, and zero production runtime vulnerabilities (`npm audit --omit=dev` reports 0 vulnerabilities). Full `npm audit` currently reports 4 moderate advisories strictly inside build-time `devDependencies` (`vite-plugin-pwa@2.0.0 > workbox-build > glob / minimatch`: GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4). Neither `glob` nor `minimatch` is bundled into the shipped browser application or service worker; they execute only against static local `dist/` build paths during `vite build`. Tracked for removal as soon as upstream `workbox-build` upgrades `glob` without requiring a major downgrade of `vite-plugin-pwa`.

---

## 4. Content Security Policy (CSP)

### Cloudflare Pages (`public/_headers`)
```text
Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https:; img-src 'self' data:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';
```
Paired with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and restrictive `Permissions-Policy`. The Service Worker (`/sw.js`) runs under `connect-src 'self'` and `runtimeCaching: []` so it never intercepts cross-origin HTTPS RPC calls.

### GitHub Pages (`index.html` `<meta http-equiv="Content-Security-Policy">`)
Identical strict policy with `frame-ancestors 'none'` omitted from the `<meta>` tag (per W3C CSP Level 3 specification, `frame-ancestors` is ignored in meta tags and triggers browser console warnings; HTTP header enforcement remains active in `public/_headers`).

---

## 5. Wallet Separation & Self-Custody Best Practices

**Never** enter the seed phrase of your long-term cold storage or hardware wallet into any web application, and **never** sweep directly into a centralized exchange (CEX) deposit address.
1. **Receiving / Deposit HD Wallet (Hot/Warm)**: Dedicated BIP-39 wallet whose `xpub` generates per-invoice/per-user deposit sub-addresses (`m/44'/60'/0'/0/i`). Only this receiving wallet's mnemonic is loaded transiently into One-Click Sweeper during a sweep window.
2. **Cold Treasury Address (Self-Custodial Public Address Only)**: Hardware wallet (Ledger, Trezor, Keystone) or multisig (Safe) address pasted into **Treasury Address** as a public `0x...` address only. Consolidate into your own self-custodial treasury first before ever transferring to a centralized exchange to avoid AML/compliance deposit freezes or uncredited multi-source transfers.

---

## 6. Independent Network Verification (DevTools Audit)

Anyone can verify One-Click Sweeper's network behavior in 30 seconds:
1. Open the app and press `F12` → **Network** tab (check *Preserve log*).
2. Open the interactive `#/docs` guide: verify **0 outbound network requests** occur while interacting with all 4 static demo lessons.
3. Return to the Sweeper Wizard, switch **Environment** to **Testnet** (**Base Sepolia** or **BSC Testnet**) using a dedicated throwaway test wallet (never a mainnet seed), and run a real scan or test sweep: verify that the **only** outbound requests are standard JSON-RPC `POST` calls (`eth_chainId`, `eth_call`, `eth_getBalance`, `eth_estimateGas`, `eth_sendRawTransaction`, `eth_getTransactionReceipt`, `eth_getTransactionByHash`) sent directly to the exact HTTPS RPC endpoint you selected — and inspect every payload to confirm zero mnemonics or private keys ever leave your browser.

---

## 7. Responsible Disclosure

If you discover a security vulnerability, please do not open a public issue with exploit details. Contact the repository maintainer privately via GitHub Security Advisories (`Security` → `Report a vulnerability`) with reproduction steps and impact assessment.
