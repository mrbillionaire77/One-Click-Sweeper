# One-Click Sweeper — System Architecture

This document defines the runtime architecture, trust boundaries, cryptographic lifecycle, RPC batching limits, and folder structure of **One-Click Sweeper**.

---

## 1. High-Level Architecture & Trust Boundaries

One-Click Sweeper isolates all seed phrases, HD derivation, and raw transaction signing inside a dedicated Web Worker (bundled as a self-contained classic IIFE). The main UI thread never persists secret material (shared shell `localStorage` stores only `one-click-sweeper:theme`, `one-click-sweeper:locale`, and public-only wizard checkpoints `one-click-sweeper:batch:v1`, while Workbox precaches static app assets only with `runtimeCaching: []` disabling runtime network caching) and never receives derived private keys back from the worker. The companion **`#/xpub`** route (`src/features/xpub/`) is lazy-loaded with its own dedicated 0-network classic IIFE worker (`xpub.worker.ts`) and dependency-free error module (`xpub-errors.ts`), exports strictly Change-level `m/44'/60'/0'/0` `xpub` strings (never `xprv`), wipes seed + `@scure/bip32` `_privateKey` fields before deriving `#0`–`#4` previews strictly from the public `xpub`, and terminates via a race-free acknowledged `WIPE` → `WIPED` handshake.

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                        BROWSER MAIN THREAD (React UI)                      │
│  ┌──────────────────────┐  ┌────────────────────────────────────────────┐  │
│  │ App Shell & Chrome   │  │ Hash Router (#/ Wizard  OR  #/docs Lazy)   │  │
│  │ • Top Bar & Nav      │  │ ┌──────────────────┐  ┌──────────────────┐ │  │
│  │ • EN / AR i18n       │  │ │ Desktop StepRail │  │ 4-Step Wizard    │ │  │
│  │ • Dark / Light Theme │  │ │ Mobile StepBar   │  │ 1. Setup         │ │  │
│  │ • PWA Install/Update │  │ │ Online Indicator │  │ 2. Scan & Select │ │  │
│  └──────────────────────┘  │ └──────────────────┘  │ 3. Preview Gate  │ │  │
│                            │                       │ 4. Execute/Wipe  │ │  │
│  ┌──────────────────────┐  └───────────────────────┼─────────┬────────┘ │  │
│  │ Zero-Secret Storage  │◀── Public Metadata Only ─┘         │          │  │
│  │ • localStorage State │    (index, address, status,        │          │  │
│  │ • JSON Export/Import │     gasTxHash, sweepTxHash)        │          │  │
│  └──────────────────────┘                                    │          │  │
└──────────────────────────────────────────────────────────────┼──────────┘  │
                    Typed postMessage Bridge                   │
                    (Secrets passed into Worker once;          │
                     private keys NEVER leave Worker)          │
┌──────────────────────────────────────────────────────────────▼──────────┐
│                 ISOLATED CRYPTO & SWEEP WEB WORKER                      │
│  ┌────────────────────────────┐   ┌──────────────────────────────────┐  │
│  │ Volatile Key Vault         │   │ EVM Engine (viem v2)             │  │
│  │ • @scure/bip39 + bip32     │──▶│ • Live eth_chainId Assertion     │  │
│  │ • Path: m/44'/60'/0'/0/i   │   │ • Multicall3 Batch Scanner       │  │
│  │ • Sign tx via raw key byte │   │ • EIP-1559 + L2 Fee Buffer Calc  │  │
│  │ • Immediate Uint8Array     │   │ • Funder Pre-Flight Balance Gate │  │
│  │   zeroing (.fill(0))       │   │ • Sequential Nonce & Retry Loop  │  │
│  └────────────────────────────┘   │ • On-Chain Chainlink USD Feeds   │  │
│                                   └────────────────┬─────────────────┘  │
└────────────────────────────────────────────────────┼────────────────────┘
                                                     │ HTTPS-Only JSON-RPC
                                                     │ (CSP connect-src https:)
                                                     ▼
                                     ┌──────────────────────────────┐
                                     │ User-Selected EVM RPC Node   │
                                     │ (Mainnet: BSC/Base/Arbitrum  │
                                     │  Testnet: Base Sepolia /     │
                                     │  BSC Testnet / Custom HTTPS) │
                                     └──────────────────────────────┘
```

---

## 2. HD Derivation & Key Zeroing Flow

1. User enters a 12-word or 24-word BIP-39 mnemonic in Step 1 (held transiently in main-thread React state/DOM while editing and validated client-side for word count and checksum, never persisted or logged; migrating Step 1 secret inputs to uncontrolled refs is tracked as `H-01` for `v1.3.0`).
2. When scanning or executing, the controller sends the mnemonic into the dedicated Web Worker (`SCAN` / `EXECUTE`) and immediately clears raw mnemonic inputs once scanning completes or upon wipe.
3. Inside the Worker:
   - `mnemonicToSeedSync(mnemonic)` yields a 64-byte `Uint8Array` seed.
   - `HDKey.fromMasterSeed(seed)` derives the account node at `m/44'/60'/0'/0`.
   - Each index `i` derives child `m/44'/60'/0'/0/i`.
   - For scanning, only the public compressed key → EIP-55 checksummed EVM address is retained; child private key bytes are immediately zeroed (`child.privateKey.fill(0)`).
   - For signing a transaction, the worker derives child `i` on demand, converts the 32-byte private key into a transient signing account, signs the EIP-155 transaction locally, broadcasts the raw signed transaction, and immediately executes `privBytes.fill(0)` in a `finally` block.
   - In `#/xpub` (`xpub-engine.ts`), Phase 1 zeroes `seed` and calls `wipePrivateData()` on `root` and `changeNode` (zeroing internal `_privateKey` fields; `_chainCode` relies on JS GC / worker `terminate()`) before Phase 2 derives preview addresses purely from `HDKey.fromExtendedKey(xpub).deriveChild(i)` via `decompressSecp256k1PublicKey` + `publicKeyToAddress`.
4. On **Wipe Memory & Reset** (or `WIPE` command / unmount):
   - The Worker zeroes the master seed buffer, extended key private bytes, and optional custom gas-funder private key buffer, clears internal references, and the main thread calls `worker.terminate()` (with `#/xpub` awaiting the acknowledged `WIPED` reply or bounded timeout before terminating the detached worker).

---

## 3. Core Safety Invariants

### 3.1 Live `eth_chainId` RPC Assertion
Before any Live RPC scan (Step 2) or sweep execution (Step 4), the worker invokes `eth_chainId` (`publicClient.getChainId()`) and compares it strictly against `config.chainId`. Any mismatch immediately aborts the operation with a descriptive bilingual error so transactions are never prepared or signed against the wrong chain.

### 3.2 Strict `bigint` Arithmetic, Native Sweep Formula & Dynamic L2 L1-Data Fees
All Wei, Gwei, gas limit, and ERC-20 base-unit calculations strictly use native TypeScript `bigint`:
- **ERC-20 Sweep**: Transfers the exact `tokenBalanceRaw: bigint`. Phase A computes gas deficits using a **120% ceiling buffer** (`DEFAULT_TOPUP_BUFFER_BPS = 12_000n`), strictly `>=` Phase B's **115% ERC-20 gas limit multiplier** (`ERC20_SAFE_GAS_MULTIPLIER_BPS = 11_500n`).
- **Native Sweep (`BNB` / `ETH`)**:
  ```text
  maxTxFee         = gasLimit * maxFeePerGas + l1DataFeeBuffer
  sweepableAmount  = nativeBalance > maxTxFee ? nativeBalance - maxTxFee : 0n
  ```
  - On **Base** (`8453`) and **Base Sepolia** (`84532`), `estimateLiveL1DataFee()` queries the OP-Stack post-Fjord `GasPriceOracle` (`0x420000000000000000000000000000000000000F`, `getL1FeeUpperBound(uint256)` using `250n` bytes for ERC-20 and `150n` bytes for native) and applies a 115% buffer, falling back safely to the static Wei buffer on RPC failure.
  - On **Arbitrum** (`42161` / `421614`), `estimateLiveL1DataFee()` queries `ArbGasInfo` (`0x000000000000000000000000000000000000006C`, `getL1BaseFeeEstimate()`) with safe static fallback.
- **EIP-1559 & Legacy `gasPrice` Compatibility**: `fetchLiveFees()` queries `estimateFeesPerGas()` first; if the RPC does not support EIP-1559, it switches to legacy `eth_gasPrice` and signs strict Type-0 legacy transactions (`gasPrice` only, omitting `maxFeePerGas` / `maxPriorityFeePerGas`).
- Decimal strings are produced strictly at the UI display and JSON serialization boundary using our lightweight `formatUnits` helper (`src/lib/evm-utils.ts`).

### 3.3 Active Gas-Funder & Treasury Collision Guard
Regardless of whether `gasFunderMode` is `'index0'` or `'customKey'`:
- The active `funderAddress` is **never self-funded** (`gasDeficitWei = 0n`).
- In **Native Sweep** mode, any derived address matching `funderAddress` (including Index `0` in `index0` mode or a colliding derived address in `customKey` mode) is unconditionally excluded from sweeping (`isFunderProtected = true`) so it never drains gas needed for other sub-addresses.
- Execution is strictly blocked (both in Step 3 pre-flight and inside the Worker) if `treasuryAddress === funderAddress`.
- In **ERC-20 Sweep** mode, the active funder may sweep its own ERC-20 balance **only** if `funderBalance >= totalGasTopUps + funderOwnGasFees` (with its own ERC-20 fee aligned to the same 120% safety buffer), executing with sequentially tracked nonces reconciled on error.

### 3.4 Pre-Flight Gas Funder Balance Check (Step 3)
Before Step 4 can be unlocked:
- The worker queries the live native balance of the resolved gas-funder address (Index 0 or custom gas-funder key) and refreshes live gas fees + L2 L1-data fee estimation.
- Computes:
  - `totalGasTopUps`: sum of `gasDeficitWei` across all selected non-funder ERC-20 sub-addresses (each already inspects existing native gas on that sub-address first).
  - `funderOwnGasFees`: `(numberOfTopUpTxs * nativeTransferMaxTxFee) + (index0Erc20SweepIncluded ? bufferedErc20MaxTxFee : 0n)`.
  - `totalFunderRequired = totalGasTopUps + funderOwnGasFees`.
- If `funderBalance < totalFunderRequired` or live gas exceeds `MAX_GWEI`, Step 3 blocks execution and renders the exact shortfall (`totalFunderRequired - funderBalance`) in the network's native asset.

### 3.5 Dust & Negative-ROI Protection
Every scanned address is evaluated live in `bigint` + safe scaled USD estimates (using user-configurable reference prices with zero external HTTP oracle APIs (on-chain Chainlink feeds queried only over the user's configured RPC)):
- `MIN_SWEEP_USD`: filters out balances below the operator's USD threshold.
- `MAX_GWEI`: blocks execution both in Step 3 pre-flight and inside the live worker if `maxFeePerGas` exceeds the configured Gwei ceiling.
- `MAX_GAS_RATIO` (default `5%`): flags addresses where estimated total sweep gas (top-up + sweep) exceeds `5%` of the address's USD value.

---

## 4. RPC Batching & Resource Limits

To protect both desktop browsers and low-RAM smartphones:
- **Scan Cap**: Max `200` addresses per scan window (`endIndex - startIndex + 1 <= 200`, configurable start offset for larger ranges).
- **Multicall3 Batching**: Uses universal Multicall3 (`0xcA11bde05977b3631167028862bE2a173976CA11`) to read both ERC-20 `balanceOf(addr)` and `getEthBalance(addr)` in chunks of **25 addresses per RPC call** (`batchSize: 8192`) with **max 2 concurrent batches**.
- **Failure-Safe Automatic Fallback**: Every Multicall3 sub-call status is verified. If Multicall3 is unavailable, reverts, **or returns any `status !== 'success'` sub-call**, the scanner refuses to substitute `0n` and automatically falls back to direct verified RPC calls (`eth_getBalance` / `eth_call`, concurrency `2`).
- **Retry & Backoff**: Transient RPC errors (`429`, `502`, `503`, timeout) retry at two layers: the inner `viem` HTTP transport (`http(rpcUrl, { timeout: timeoutMs, retryCount: 2, retryDelay: 500 })`) plus the worker's `withRetry` wrapper (up to `3` retries with capped exponential backoff: `500ms`, `1500ms`, `3000ms`).

---

## 5. Resumable Sweep State Machine (Zero Secrets Stored)

```text
   [SELECTED]
       │
       ├── Native Sweep OR existingNativeBalance >= bufferedSweepGas ──┐
       │                                                               │
       ▼ (gasDeficitWei > 0n)                                          │
  [PENDING_GAS] ──(Funder sends exact delta)──▶ [GAS_SENT]             │
       │                                            │                  │
       │ (Network drop / error)        (Receipt confirmed / resumed)   │
       ▼                                            ▼                  │
    [FAILED] ◀───────────(retryable)────────── [SWEEP_SENT] ◀──────────┘
                                                    │
                                       (Sweep receipt confirmed)
                                                    ▼
                                                 [DONE]
```

On every transition, a public-only checkpoint (`batchId`, `networkEnv`, `chainId`, `tokenAddress`, `treasuryAddress`, `gasFunderMode`, `items[{ index, address, status, amountRaw, gasTxHash, sweepTxHash, lastError }]`) is written to `localStorage` under `one-click-sweeper:batch:v1` and can be exported/imported as JSON. Whenever a `gasTxHash` or `sweepTxHash` exists on resume (regardless of whether the prior status was `GAS_SENT`, `SWEEP_SENT`, or `FAILED`), the worker unconditionally checks both `getTransactionReceipt` and mempool `getTransaction`: if the earlier tx is still pending or unreachable, it holds the state with a retryable warning instead of double-funding or broadcasting a duplicate sweep. After any broadcast/RPC error, `funderNonce` is reconciled live via `eth_getTransactionCount(..., 'pending')`.

---

## 6. Folder Structure (Mirroring `One-Click-Key`)

```text
.
├── .github/workflows/deploy.yml     # GitHub Pages CI/CD + quality gates
├── public/
│   ├── _headers                     # Cloudflare Pages HTTP security headers
│   ├── favicon.svg                  # Brand vector icon
│   ├── apple-touch-icon.png         # 180x180 iOS Safari PNG icon
│   ├── pwa-192x192.png              # 192x192 PWA icon
│   ├── pwa-512x512.png              # 512x512 PWA icon
│   ├── pwa-maskable-512x512.png     # 512x512 padded maskable PWA icon
│   ├── robots.txt                   # Search engine crawl rules
│   └── sitemap.xml                  # Static sitemap
├── scripts/
│   ├── generate-icons.mjs           # Deterministic zero-dep PNG icon builder
│   └── lint-security.mjs            # Static security & policy linter
├── src/
│   ├── __tests__/                   # Vitest unit, math, schema, mocked-RPC worker & docs tests
│   ├── components/                  # Header, Footer, BrandLogo, PWA UI, primitives
│   ├── crypto/                      # Web Worker, worker-engine, hd-vault, networks, bigint math
│   ├── features/
│   │   ├── docs/                    # Isolated lazy-loaded #/docs guide (0 worker coupling)
│   │   ├── wizard/                  # 4-step responsive sweeper wizard + StepRail
│   │   └── xpub/                    # Isolated lazy-loaded #/xpub offline worker & UI (0 network, 0 xprv)
│   ├── hooks/                       # useOnlineStatus, usePWAInstall
│   ├── i18n/                        # Typed English LTR + Arabic RTL dictionaries
│   ├── lib/                         # cn(), lightweight evm-utils, batch storage, formatters
│   ├── schemas/                     # Strict Zod validation schemas
│   ├── App.tsx
│   ├── index.css                    # Tailwind CSS + strictly scoped latin/arabic .woff2 fonts
│   └── main.tsx
├── PLAN.md
├── ARCHITECTURE.md
├── SECURITY.md
├── DOCS_SPEC.md
├── README.md
├── DEPLOY.md
└── CONTRIBUTING.md
```
