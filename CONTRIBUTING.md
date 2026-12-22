# Contributing to One-Click Sweeper

Thank you for helping keep **One-Click Sweeper** transparent, secure, and accessible!

---

## Security & Supply-Chain Rules

Because this tool handles BIP-39 mnemonics and EVM signing keys inside the user's browser, every pull request must uphold these non-negotiable standards:

1. **Zero Secret Persistence**: Never write mnemonics, seeds, or private keys to `localStorage`, `sessionStorage`, IndexedDB, cookies, URL state, or `console.log`.
2. **Strict Worker Boundary**: Keep all key derivation and transaction signing inside `src/crypto/sweeper.worker.ts` and `src/crypto/worker-engine.ts`, and zero temporary `Uint8Array` buffers (`fill(0)`) immediately after use.
3. **Strict `bigint` Financial Math**: Never use floating-point `Number` arithmetic for Wei, Gwei, or token base units.
4. **Minimal Audited Dependencies**: Do not add unmaintained, obfuscated, or redundant packages, and never introduce external CDNs, external font links, or analytics scripts.
5. **Isolated Docs**: Keep `src/features/docs/` completely decoupled from `src/crypto/` (static demo data only).
6. **Bilingual Parity**: Every new UI string must be added to both `src/i18n/en.ts` and `src/i18n/ar.ts`, with `dir="ltr"` + `[unicode-bidi:isolate]` around technical hex/numeric values.

---

## Pull Request Checklist

Before opening a pull request, run all local verification gates:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm audit
```

Update `PLAN.md`, `ARCHITECTURE.md`, `SECURITY.md`, or `DOCS_SPEC.md` whenever behavior, headers, or architecture changes.
