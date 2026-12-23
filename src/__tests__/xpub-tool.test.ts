import fs from 'node:fs';
import path from 'node:path';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync } from '@scure/bip39';
import { describe, expect, it } from 'vitest';
import { VolatileKeyVault } from '@/crypto/hd-vault';
import {
  isDocsAppRoute,
  isXpubAppRoute,
  parseHashRoute,
  routeToHash,
} from '@/features/docs/router';
import {
  createXpubWorkerEngine,
  deriveChangeLevelXpub,
  generateWalletXpub,
  sanitizeXpubErrorMessage,
  XPUB_DERIVATION_BASE_PATH,
} from '@/features/xpub/xpub-engine';
import type { XpubWorkerResponse } from '@/features/xpub/xpub-types';

const TEST_MNEMONIC_12 =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Isolated Offline #/xpub Generator & Extractor', () => {
  it('achieves exact address parity with VolatileKeyVault (hd-vault.ts) across indices i = 0..10 and matches backend HDKey.fromExtendedKey(xpub).deriveChild(i)', () => {
    const vault = new VolatileKeyVault();
    vault.loadSession(TEST_MNEMONIC_12);

    try {
      const bundle = deriveChangeLevelXpub(TEST_MNEMONIC_12, 11);
      expect(bundle.derivationBasePath).toBe("m/44'/60'/0'/0");
      expect(bundle.xpub.startsWith('xpub')).toBe(true);
      expect(bundle.xpub.includes('xprv')).toBe(false);
      expect(bundle.previewAddresses).toHaveLength(11);
      expect(bundle.zeroedBuffers).toBeGreaterThan(0);

      // Reconstruct the backend watch-only HDNode purely from the exported Change-level xpub
      const backendNode = HDKey.fromExtendedKey(bundle.xpub);
      expect(backendNode.privateKey).toBeNull();

      // Verify exact parity for i = 0..10 against VolatileKeyVault, master-seed publicKey, and backend deriveChild(i)
      const masterChangeNode = HDKey.fromMasterSeed(mnemonicToSeedSync(TEST_MNEMONIC_12, '')).derive(
        XPUB_DERIVATION_BASE_PATH,
      );

      for (let i = 0; i <= 10; i += 1) {
        const expected = vault.deriveAddress(i);
        const preview = bundle.previewAddresses[i];
        expect(preview.index).toBe(i);
        expect(preview.derivationPath).toBe(`${XPUB_DERIVATION_BASE_PATH}/${i}`);
        expect(preview.address).toBe(expected.address);

        // Backend must call deriveChild(i) — never derive("m/0/i")
        const expectedChildPub = masterChangeNode.deriveChild(i).publicKey;
        const childDirect = backendNode.deriveChild(i);
        const childWrongDoubleDerive = backendNode.derive(`m/0/${i}`);
        expect(expectedChildPub).not.toBeNull();
        expect(childDirect.publicKey).not.toBeNull();
        expect(childWrongDoubleDerive.publicKey).not.toBeNull();
        expect(Buffer.from(childDirect.publicKey!).toString('hex')).toBe(
          Buffer.from(expectedChildPub!).toString('hex'),
        );
        expect(Buffer.from(childDirect.publicKey!).toString('hex')).not.toBe(
          Buffer.from(childWrongDoubleDerive.publicKey!).toString('hex'),
        );
      }

      // Cross-check exact BIP-44 Ethereum standard vector for index 0
      expect(bundle.previewAddresses[0].address).toBe(
        '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
      );
    } finally {
      vault.wipe();
    }
  });

  it('generates valid 12-word and 24-word wallets with xpub-only export and exact 5-address default preview', () => {
    const w12 = generateWalletXpub(12);
    expect(w12.mode).toBe('create');
    expect(w12.wordCount).toBe(12);
    expect(w12.mnemonic.split(' ')).toHaveLength(12);
    expect(w12.xpub.startsWith('xpub')).toBe(true);
    expect(w12.previewAddresses).toHaveLength(5);

    const w24 = generateWalletXpub(24);
    expect(w24.mode).toBe('create');
    expect(w24.wordCount).toBe(24);
    expect(w24.mnemonic.split(' ')).toHaveLength(24);
    expect(w24.xpub.startsWith('xpub')).toBe(true);
    expect(w24.previewAddresses).toHaveLength(5);

    // Re-extracting the freshly generated 24-word mnemonic must match its xpub & addresses identically
    const reExtracted = deriveChangeLevelXpub(w24.mnemonic, 5);
    expect(reExtracted.xpub).toBe(w24.xpub);
    expect(reExtracted.previewAddresses).toEqual(w24.previewAddresses);
  });

  it('normalizes mixed casing/extra whitespace and rejects invalid mnemonics cleanly through the worker engine', () => {
    const messages: XpubWorkerResponse[] = [];
    const engine = createXpubWorkerEngine({ post: (m) => messages.push(m) });

    engine.handleMessage({
      id: 'ok_1',
      type: 'EXTRACT_XPUB',
      payload: { mnemonic: `  ABANDON\n  abandon\t ${TEST_MNEMONIC_12.split(' ').slice(2).join(' ')}  ` },
    });

    const okMsg = messages.find((m) => m.id === 'ok_1');
    expect(okMsg?.type).toBe('RESULT');
    if (okMsg?.type === 'RESULT') {
      expect(okMsg.payload.mode).toBe('extract');
      expect(okMsg.payload.xpub.startsWith('xpub')).toBe(true);
      expect(okMsg.payload.previewAddresses[0].address).toBe(
        '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
      );
      expect('mnemonic' in okMsg.payload).toBe(false);
    }

    engine.handleMessage({
      id: 'bad_1',
      type: 'EXTRACT_XPUB',
      payload: { mnemonic: 'abandon abandon abandon invalidword' },
    });
    const badMsg = messages.find((m) => m.id === 'bad_1');
    expect(badMsg?.type).toBe('ERROR');
    if (badMsg?.type === 'ERROR') {
      expect(badMsg.payload.code).toBe('INVALID_MNEMONIC');
    }

    engine.handleMessage({ id: 'wipe_1', type: 'WIPE' });
    expect(messages.find((m) => m.id === 'wipe_1')?.type).toBe('WIPED');
  });

  it('sanitizes 64-hex private key patterns and xprv tokens in worker error messages', () => {
    const rawHex = '0x' + 'a'.repeat(64);
    const bareHex = 'b'.repeat(64);
    const fakeXprv = 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
    const sanitized = sanitizeXpubErrorMessage(
      new Error(`Failed near ${rawHex} and ${bareHex} and ${fakeXprv}`),
    );
    expect(sanitized).not.toContain(rawHex);
    expect(sanitized).not.toContain(bareHex);
    expect(sanitized).not.toContain('xprv9s21');
    expect(sanitized).toContain('[REDACTED_HEX]');
    expect(sanitized).toContain('[REDACTED_XPRV]');
  });

  it('routes #/xpub cleanly without triggering DocsShell', () => {
    expect(parseHashRoute('#/xpub')).toBe('/xpub');
    expect(parseHashRoute('#/xpub/')).toBe('/xpub');
    expect(routeToHash('/xpub')).toBe('#/xpub');
    expect(isXpubAppRoute('/xpub')).toBe(true);
    expect(isDocsAppRoute('/xpub')).toBe(false);
    expect(isXpubAppRoute('/')).toBe(false);
    expect(isXpubAppRoute('/docs')).toBe(false);
  });

  it('enforces strict static isolation across src/features/xpub/ (zero @/crypto imports, zero network/storage calls, zero Copy Mnemonic button)', () => {
    const xpubDir = path.resolve(process.cwd(), 'src/features/xpub');
    const files = collectTsFiles(xpubDir);
    expect(files.length).toBeGreaterThanOrEqual(6);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(process.cwd(), file);

      expect(content, `${rel} must not import from @/crypto/`).not.toMatch(/from\s+['"]@\/crypto\//);
      expect(content, `${rel} must not import @noble/curves directly`).not.toMatch(
        /from\s+['"]@noble\/curves/,
      );
      expect(content, `${rel} must not call fetch()`).not.toMatch(/\bfetch\s*\(/);
      expect(content, `${rel} must not instantiate viem RPC clients`).not.toMatch(
        /\bcreatePublicClient\b|\bcreateWalletClient\b|\bhttp\s*\(/,
      );
      expect(content, `${rel} must not touch localStorage or sessionStorage`).not.toMatch(
        /\blocalStorage\b|\bsessionStorage\b/,
      );
      expect(content, `${rel} must never read privateExtendedKey`).not.toMatch(
        /\bprivateExtendedKey\b/,
      );
      expect(content, `${rel} must never have a Copy Mnemonic action`).not.toMatch(
        /copy\s+mnemonic/i,
      );
      expect(content, `${rel} must never write mnemonic to clipboard`).not.toMatch(
        /writeText\s*\([^)]*mnemonic/i,
      );
    }
  });
});
