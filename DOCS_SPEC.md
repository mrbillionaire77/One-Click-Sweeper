# Interactive Beginner's Guide Specification (`#/docs`)

Mirrors the isolated, lazy-loaded educational architecture of `One-Click-Key`. The entire `#/docs` subsystem lives under `src/features/docs/`, loads on demand via `React.lazy(() => import('@/features/docs/DocsShell'))`, has **zero imports** from `src/crypto/`, and operates strictly on static demonstration fixtures.

---

## Entry & Navigation Contract

- **Entry Point**: Clear header & footer link (`"New to HD Sweeping?"` / `"جديد على سحب المحافظ؟"`) navigating to `#/docs`.
- **Safe Session Guard**: If the user has active secrets or an uncompleted sweep in the main wizard, navigating to `#/docs` displays an inline confirmation dialog before leaving the wizard view.
- **Bilingual Support**: Complete English (LTR) and Arabic (RTL) lesson copy, interactive controls, and strict `dir="ltr"` isolation on all demo hex addresses, derivation paths, Gwei values, and transaction hashes.
- **Persistent Demo Banner**: Every docs page displays a clean, unmistakable notice confirming that all addresses, balances, and transactions shown are static educational examples — never real funds or live RPC requests.

---

## 4-Lesson Interactive Walkthrough

### Overview (`#/docs`)
- Introduces the 4-step mental model of HD wallet sweeping and links cleanly into Lessons 1–4 plus a direct CTA back to the live sweeper wizard (`#/`).

### Lesson 1 — HD Wallets, `xpub` & Derivation Paths (`#/docs/setup/1`)
- **Concept**: Explains how a single BIP-39 recovery phrase derives deterministic deposit addresses along `m/44'/60'/0'/0/i`, and why operators separate a receiving HD wallet from a cold treasury address.
- **Interactive Widget**: Derivation Path Inspector — users step through demo indices `0` to `4` to see how each index maps to a distinct `0x...` address while Index `0` can be reserved as the gas funder.

### Lesson 2 — Native Gas Funding & L2 Fee Mechanics (`#/docs/setup/2`)
- **Concept**: Explains why ERC-20 transfers require native gas (`BNB` on BSC, `ETH` on Base/Arbitrum), how One-Click Sweeper checks existing native gas on each sub-address first to fund only the exact missing delta, and why Base/Arbitrum require an L1 data-fee buffer.
- **Interactive Widget**: Gas Delta Calculator — users toggle between BSC, Base, and Arbitrum and adjust an example sub-address's existing native balance to see the exact top-up delta (`max(0, required - existing)`) update live.

### Lesson 3 — Dust Protection & Negative-ROI Guards (`#/docs/setup/3`)
- **Concept**: Teaches why sweeping tiny balances can lose money to gas fees and explains the three built-in guards (`MIN_SWEEP_USD`, `MAX_GWEI`, and the `5%` gas-to-balance ratio).
- **Interactive Widget**: Live Dust Filter Simulator — users adjust `MIN_SWEEP_USD`, `Max Gas Ratio (%)`, and `Simulated Sweep Gas Cost (USD)` sliders against 4 static demo deposit addresses to immediately watch which sub-addresses qualify as sweepable vs. filtered as dust.

### Lesson 4 — Safe Sweeping, Resumable State & Memory Wipe (`#/docs/setup/4`)
- **Concept**: Walks through the per-address state machine (`PENDING_GAS → GAS_SENT → SWEEP_SENT → DONE`), explains why zero-secret `localStorage`/JSON checkpoints + mempool verification prevent double-funding on network drops, warns users never to sweep directly into centralized exchange (CEX) deposit addresses (consolidate into a self-custodial cold wallet first), shows how to audit DevTools Network payloads, and explains `Uint8Array.fill(0)` memory wiping.
- **Interactive Widget**: State Machine Stepper — users click through a simulated interrupted sweep and recovery to see how `GAS_SENT` resumes directly at `SWEEP_SENT` without sending duplicate gas.
