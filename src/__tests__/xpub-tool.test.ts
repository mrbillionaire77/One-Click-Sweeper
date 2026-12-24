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
  XpubWorkerController,
  XpubWorkerError,
  type XpubWorkerLike,
} from '@/features/xpub/xpub-controller';
import {
  createXpubWorkerEngine,
  decompressSecp256k1PublicKey,
  deriveChangeLevelXpub,
  generateWalletXpub,
  XPUB_DERIVATION_BASE_PATH,
} from '@/features/xpub/xpub-engine';
import { sanitizeXpubErrorMessage } from '@/features/xpub/xpub-errors';
import type { XpubWorkerRequest, XpubWorkerResponse } from '@/features/xpub/xpub-types';

const TEST_MNEMONIC_12 =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const TEST_MNEMONIC_24 =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art';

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
  it('achieves exact address parity with VolatileKeyVault (hd-vault.ts) across indices i = 0..10 for 12-word BIP-39 vector and wipes all 3 private targets (F-03, F-08)', () => {
    const vault = new VolatileKeyVault();
    vault.loadSession(TEST_MNEMONIC_12);

    try {
      const bundle = deriveChangeLevelXpub(TEST_MNEMONIC_12, 11);
      expect(bundle.wordCount).toBe(12);
      expect(bundle.derivationBasePath).toBe("m/44'/60'/0'/0");
      expect(bundle.xpub.startsWith('xpub')).toBe(true);
      expect(bundle.xpub.includes('xprv')).toBe(false);
      expect(bundle.previewAddresses).toHaveLength(11);
      // F-08: Exact count of real wiped targets: seed, root (_privateKey), changeNode (_privateKey)
      expect(bundle.zeroedBuffers).toBe(3);

      // Reconstruct the backend watch-only HDNode purely from the exported Change-level xpub
      const backendNode = HDKey.fromExtendedKey(bundle.xpub);
      expect(backendNode.privateKey).toBeNull();

      // Verify exact parity for i = 0..10 against VolatileKeyVault, master-seed publicKey, and backend deriveChild(i)
      const masterChangeNode = HDKey.fromMasterSeed(mnemonicToSeedSync(TEST_MNEMONIC_12, '')).derive(
        XPUB_DERIVATION_BASE_PATH,
      );

      let sawEvenPrefix = false;
      let sawOddPrefix = false;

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

        if (childDirect.publicKey![0] === 0x02) sawEvenPrefix = true;
        if (childDirect.publicKey![0] === 0x03) sawOddPrefix = true;

        expect(Buffer.from(childDirect.publicKey!).toString('hex')).toBe(
          Buffer.from(expectedChildPub!).toString('hex'),
        );
        expect(Buffer.from(childDirect.publicKey!).toString('hex')).not.toBe(
          Buffer.from(childWrongDoubleDerive.publicKey!).toString('hex'),
        );
      }

      // Ensure our pure BigInt decompression exercised both 0x02 (even y) and 0x03 (odd y) prefixes
      expect(sawEvenPrefix).toBe(true);
      expect(sawOddPrefix).toBe(true);

      // Cross-check exact BIP-44 Ethereum standard vector for index 0
      expect(bundle.previewAddresses[0].address).toBe(
        '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
      );
    } finally {
      vault.wipe();
    }
  });

  it('achieves exact address parity with VolatileKeyVault across indices i = 0..10 for standard 24-word BIP-39 vector (F-07, F-08)', () => {
    const vault = new VolatileKeyVault();
    vault.loadSession(TEST_MNEMONIC_24);

    try {
      const bundle = deriveChangeLevelXpub(TEST_MNEMONIC_24, 11);
      expect(bundle.wordCount).toBe(24);
      expect(bundle.derivationBasePath).toBe("m/44'/60'/0'/0");
      expect(bundle.xpub.startsWith('xpub')).toBe(true);
      expect(bundle.previewAddresses).toHaveLength(11);
      expect(bundle.zeroedBuffers).toBe(3);

      const backendNode = HDKey.fromExtendedKey(bundle.xpub);
      expect(backendNode.privateKey).toBeNull();

      for (let i = 0; i <= 10; i += 1) {
        const expected = vault.deriveAddress(i);
        const preview = bundle.previewAddresses[i];
        expect(preview.index).toBe(i);
        expect(preview.derivationPath).toBe(`${XPUB_DERIVATION_BASE_PATH}/${i}`);
        expect(preview.address).toBe(expected.address);
      }

      // Cross-check exact BIP-44 Ethereum standard 24-word vector for index 0
      expect(bundle.previewAddresses[0].address).toBe(
        '0xF278cF59F82eDcf871d630F28EcC8056f25C1cdb',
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
    expect(w12.zeroedBuffers).toBe(3);

    const w24 = generateWalletXpub(24);
    expect(w24.mode).toBe('create');
    expect(w24.wordCount).toBe(24);
    expect(w24.mnemonic.split(' ')).toHaveLength(24);
    expect(w24.xpub.startsWith('xpub')).toBe(true);
    expect(w24.previewAddresses).toHaveLength(5);
    expect(w24.zeroedBuffers).toBe(3);

    // Re-extracting the freshly generated 24-word mnemonic must match its xpub & addresses identically
    const reExtracted = deriveChangeLevelXpub(w24.mnemonic, 5);
    expect(reExtracted.xpub).toBe(w24.xpub);
    expect(reExtracted.previewAddresses).toEqual(w24.previewAddresses);
  });

  it('normalizes mixed casing/extra whitespace, rejects invalid mnemonics, and never echoes secret inputs in ERROR payloads (F-07)', () => {
    const messages: XpubWorkerResponse[] = [];
    const engine = createXpubWorkerEngine({ post: (m) => messages.push(m) });

    engine.handleMessage({
      id: 'ok_1',
      type: 'EXTRACT_XPUB',
      payload: {
        mnemonic: `  ABANDON\n  abandon\t ${TEST_MNEMONIC_12.split(' ').slice(2).join(' ')}  `,
      },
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

    const secretPhraseAttempt =
      'zebra secretcanaryalpha abandon abandon abandon abandon abandon abandon abandon abandon abandon badchecksum';
    engine.handleMessage({
      id: 'bad_1',
      type: 'EXTRACT_XPUB',
      payload: { mnemonic: secretPhraseAttempt },
    });
    const badMsg = messages.find((m) => m.id === 'bad_1');
    expect(badMsg?.type).toBe('ERROR');
    if (badMsg?.type === 'ERROR') {
      expect(badMsg.payload.code).toBe('INVALID_MNEMONIC');
      expect(badMsg.payload.message).not.toContain('secretcanaryalpha');
      expect(badMsg.payload.message).not.toContain('badchecksum');
    }

    // Wrong word count containing hex key & xprv tokens must never echo them back
    const secretHex = `0x${'f'.repeat(64)}`;
    const fakeXprv =
      'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
    engine.handleMessage({
      id: 'bad_2',
      type: 'EXTRACT_XPUB',
      payload: { mnemonic: `${secretHex} ${fakeXprv}` },
    });
    const badMsg2 = messages.find((m) => m.id === 'bad_2');
    expect(badMsg2?.type).toBe('ERROR');
    if (badMsg2?.type === 'ERROR') {
      expect(badMsg2.payload.code).toBe('INVALID_MNEMONIC');
      expect(badMsg2.payload.message).not.toContain(secretHex);
      expect(badMsg2.payload.message).not.toContain('xprv9s21');
    }

    engine.handleMessage({ id: 'wipe_1', type: 'WIPE' });
    expect(messages.find((m) => m.id === 'wipe_1')?.type).toBe('WIPED');
  });

  it('sanitizes 64-hex private key patterns, xprv tokens, and overly long strings in worker error messages', () => {
    const rawHex = '0x' + 'a'.repeat(64);
    const bareHex = 'b'.repeat(64);
    const fakeXprv =
      'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
    const sanitized = sanitizeXpubErrorMessage(
      new Error(`Failed near ${rawHex} and ${bareHex} and ${fakeXprv}`),
    );
    expect(sanitized).not.toContain(rawHex);
    expect(sanitized).not.toContain(bareHex);
    expect(sanitized).not.toContain('xprv9s21');
    expect(sanitized).toContain('[REDACTED_HEX]');
    expect(sanitized).toContain('[REDACTED_XPRV]');

    const longMsg = sanitizeXpubErrorMessage('x'.repeat(500), 'fallback', 100);
    expect(longMsg.length).toBe(100);
    expect(longMsg.endsWith('…')).toBe(true);
  });

  it('validates all decompressSecp256k1PublicKey edge cases (length, prefix, x=0, x>=P, off-curve) (F-03)', () => {
    // Wrong lengths
    expect(() => decompressSecp256k1PublicKey(new Uint8Array(0))).toThrow(/33 bytes/i);
    expect(() => decompressSecp256k1PublicKey(new Uint8Array(32))).toThrow(/33 bytes/i);
    expect(() => decompressSecp256k1PublicKey(new Uint8Array(34))).toThrow(/33 bytes/i);

    // Invalid prefixes
    const badPrefix04 = new Uint8Array(33);
    badPrefix04[0] = 0x04;
    badPrefix04[32] = 0x01;
    expect(() => decompressSecp256k1PublicKey(badPrefix04)).toThrow(/prefix/i);

    const badPrefix00 = new Uint8Array(33);
    badPrefix00[0] = 0x00;
    badPrefix00[32] = 0x01;
    expect(() => decompressSecp256k1PublicKey(badPrefix00)).toThrow(/prefix/i);

    // x = 0 (out of field range)
    const xZero = new Uint8Array(33);
    xZero[0] = 0x02;
    expect(() => decompressSecp256k1PublicKey(xZero)).toThrow(/field range/i);

    // x >= P (all 0xff)
    const xAboveP = new Uint8Array(33).fill(0xff);
    xAboveP[0] = 0x02;
    expect(() => decompressSecp256k1PublicKey(xAboveP)).toThrow(/field range/i);

    // Exact x = P = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F
    const xEqualsP = Uint8Array.from([
      0x03, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
      0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfe, 0xff,
      0xff, 0xfc, 0x2f,
    ]);
    expect(() => decompressSecp256k1PublicKey(xEqualsP)).toThrow(/field range/i);

    // Off-curve point: x = 5 -> y² = 132 (quadratic non-residue mod secp256k1 P)
    const offCurve = new Uint8Array(33);
    offCurve[0] = 0x02;
    offCurve[32] = 0x05;
    expect(() => decompressSecp256k1PublicKey(offCurve)).toThrow(/secp256k1 curve/i);
  });

  it('F-02: wipeAndTerminate awaits acknowledged WIPED before terminate(), falls back on timeout, and isolates rapid worker respawn', async () => {
    // 1) Acknowledged WIPE -> WIPED -> terminate() ordering
    const events: string[] = [];
    const ackWorker: XpubWorkerLike = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg: XpubWorkerRequest) {
        events.push(`post:${msg.type}`);
        if (msg.type === 'WIPE') {
          setTimeout(() => {
            events.push('reply:WIPED');
            this.onmessage?.({
              data: { id: msg.id, type: 'WIPED', payload: { zeroedBuffers: 0 } },
            } as MessageEvent<XpubWorkerResponse>);
          }, 10);
        } else if (msg.type === 'EXTRACT_XPUB') {
          const derived = deriveChangeLevelXpub(msg.payload.mnemonic, 5);
          this.onmessage?.({
            data: {
              id: msg.id,
              type: 'RESULT',
              payload: {
                mode: 'extract',
                wordCount: derived.wordCount,
                derivationBasePath: derived.derivationBasePath,
                xpub: derived.xpub,
                previewAddresses: derived.previewAddresses,
              },
            },
          } as MessageEvent<XpubWorkerResponse>);
        }
      },
      terminate() {
        events.push('terminate');
      },
    };

    const ctrl1 = new XpubWorkerController(() => ackWorker);
    await ctrl1.extractXpub(TEST_MNEMONIC_12);
    await ctrl1.wipeAndTerminate(500);
    expect(events).toEqual(['post:EXTRACT_XPUB', 'post:WIPE', 'reply:WIPED', 'terminate']);

    // 2) Timeout fallback when a hung worker never replies with WIPED
    let hungTerminated = false;
    const hungWorker: XpubWorkerLike = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg: XpubWorkerRequest) {
        if (msg.type === 'EXTRACT_XPUB') {
          const derived = deriveChangeLevelXpub(msg.payload.mnemonic, 5);
          this.onmessage?.({
            data: {
              id: msg.id,
              type: 'RESULT',
              payload: {
                mode: 'extract',
                wordCount: derived.wordCount,
                derivationBasePath: derived.derivationBasePath,
                xpub: derived.xpub,
                previewAddresses: derived.previewAddresses,
              },
            },
          } as MessageEvent<XpubWorkerResponse>);
        }
        // Intentionally ignore WIPE
      },
      terminate() {
        hungTerminated = true;
      },
    };

    const ctrl2 = new XpubWorkerController(() => hungWorker);
    await ctrl2.extractXpub(TEST_MNEMONIC_12);
    await ctrl2.wipeAndTerminate(30);
    expect(hungTerminated).toBe(true);

    // 3) Rapid-respawn race test: wipeAndTerminate() immediately followed by a new extractXpub()
    //    must detach worker1, spawn a brand-new worker2, ignore stale messages from worker1,
    //    and terminate ONLY worker1 without disturbing worker2.
    let spawnedCount = 0;
    let worker1Terminated = false;
    let worker2Terminated = false;

    const ctrl3 = new XpubWorkerController(() => {
      spawnedCount += 1;
      const workerIndex = spawnedCount;
      const mockWorker: XpubWorkerLike = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        postMessage(msg: XpubWorkerRequest) {
          if (workerIndex === 1 && msg.type === 'EXTRACT_XPUB') {
            // In-flight request that will be cancelled by wipeAndTerminate
            setTimeout(() => {
              // Stale late RESULT from worker1 after detach must be ignored
              mockWorker.onmessage?.({
                data: {
                  id: msg.id,
                  type: 'ERROR',
                  payload: { code: 'UNKNOWN', message: 'stale worker1 noise' },
                },
              } as MessageEvent<XpubWorkerResponse>);
            }, 15);
            return;
          }
          if (workerIndex === 1 && msg.type === 'WIPE') {
            setTimeout(() => {
              mockWorker.onmessage?.({
                data: { id: msg.id, type: 'WIPED', payload: { zeroedBuffers: 0 } },
              } as MessageEvent<XpubWorkerResponse>);
            }, 25);
            return;
          }
          if (workerIndex === 2 && msg.type === 'EXTRACT_XPUB') {
            setTimeout(() => {
              const derived = deriveChangeLevelXpub(msg.payload.mnemonic, 5);
              mockWorker.onmessage?.({
                data: {
                  id: msg.id,
                  type: 'RESULT',
                  payload: {
                    mode: 'extract',
                    wordCount: derived.wordCount,
                    derivationBasePath: derived.derivationBasePath,
                    xpub: derived.xpub,
                    previewAddresses: derived.previewAddresses,
                  },
                },
              } as MessageEvent<XpubWorkerResponse>);
            }, 10);
          }
        },
        terminate() {
          if (workerIndex === 1) worker1Terminated = true;
          if (workerIndex === 2) worker2Terminated = true;
        },
      };
      return mockWorker;
    });

    const cancelledReq = ctrl3.extractXpub(TEST_MNEMONIC_12);
    const wipePromise = ctrl3.wipeAndTerminate(200);
    // Immediately start a brand-new extraction BEFORE wipePromise resolves
    const freshReq = ctrl3.extractXpub(TEST_MNEMONIC_24);

    await expect(cancelledReq).rejects.toBeInstanceOf(XpubWorkerError);
    const freshResult = await freshReq;
    await wipePromise;

    expect(spawnedCount).toBe(2);
    expect(worker1Terminated).toBe(true);
    expect(worker2Terminated).toBe(false);
    expect(freshResult.wordCount).toBe(24);
    expect(freshResult.previewAddresses[0].address).toBe(
      '0xF278cF59F82eDcf871d630F28EcC8056f25C1cdb',
    );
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

  it('enforces strict static isolation, public-only preview derivation (F-03), real BIP-32 wiping (F-08), dependency-free errors (F-09), and mode-switch/copy-lock guards (F-01)', () => {
    const xpubDir = path.resolve(process.cwd(), 'src/features/xpub');
    const files = collectTsFiles(xpubDir);
    expect(files.length).toBeGreaterThanOrEqual(7);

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

    // F-03 & F-08: xpub-engine.ts must never use privateKeyToAccount and must call wipePrivateData()
    const engineSrc = fs.readFileSync(path.join(xpubDir, 'xpub-engine.ts'), 'utf8');
    expect(engineSrc).not.toMatch(/\bprivateKeyToAccount\b/);
    expect(engineSrc).not.toMatch(/\bbytesToHex\b/);
    expect(engineSrc).toMatch(/\bpublicKeyToAddress\b/);
    expect(engineSrc).toMatch(/\.wipePrivateData\(\)/);

    // F-09: xpub-controller.ts must never import xpub-engine.ts; xpub-errors.ts must have zero crypto/viem imports
    const controllerSrc = fs.readFileSync(path.join(xpubDir, 'xpub-controller.ts'), 'utf8');
    expect(controllerSrc).not.toMatch(/xpub-engine/);
    expect(controllerSrc).toMatch(/from\s+['"]\.\/xpub-errors['"]/);

    const errorsSrc = fs.readFileSync(path.join(xpubDir, 'xpub-errors.ts'), 'utf8');
    expect(errorsSrc).not.toMatch(/from\s+['"](?:viem|@scure|@noble)/);
    expect(errorsSrc).not.toMatch(/^\s*import\s+(?!type\b)/m);

    // F-01: XpubShell.tsx must centralize handleModeChange, disable mode tabs while isWorking, and gate canCopyXpub
    const shellSrc = fs.readFileSync(path.join(xpubDir, 'XpubShell.tsx'), 'utf8');
    expect(shellSrc).toMatch(/const handleModeChange\s*=/);
    expect(shellSrc).toMatch(/onClick=\{\(\)\s*=>\s*handleModeChange\('create'\)\}/);
    expect(shellSrc).toMatch(/onClick=\{\(\)\s*=>\s*handleModeChange\('extract'\)\}/);
    expect(shellSrc).toMatch(/disabled=\{isWorking\}/);
    expect(shellSrc).toMatch(
      /const canCopyXpub\s*=\s*!isWorking\s*&&\s*result !== null\s*&&\s*\(result\.mode === 'extract' \|\| backupConfirmed\)/,
    );
  });
});
