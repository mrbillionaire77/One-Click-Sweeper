import { HDKey } from '@scure/bip32';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { publicKeyToAddress } from 'viem/accounts';
import { sanitizeXpubErrorMessage, XpubCodedError } from './xpub-errors';
import type {
  XpubPreviewAddress,
  XpubWordCount,
  XpubWorkerRequest,
  XpubWorkerResponse,
} from './xpub-types';

export const XPUB_DERIVATION_BASE_PATH = "m/44'/60'/0'/0" as const;
export const DEFAULT_XPUB_PREVIEW_COUNT = 5;

const ALLOWED_WORD_COUNTS = new Set([12, 15, 18, 21, 24]);

// secp256k1 prime field modulus P = 2^256 - 2^32 - 977 (P ≡ 3 mod 4)
const SECP256K1_P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const SECP256K1_SQRT_EXP = (SECP256K1_P + 1n) / 4n;

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if ((e & 1n) === 1n) {
      result = (result * b) % modulus;
    }
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

/**
 * Pure BigInt secp256k1 compressed (33-byte 0x02/0x03) to uncompressed (65-byte 0x04)
 * public key decompression. Validates length, prefix, 0 < x < P, and curve equation y² = x³ + 7 (mod P).
 */
export function decompressSecp256k1PublicKey(compressed: Uint8Array): `0x04${string}` {
  if (compressed.byteLength !== 33) {
    throw new XpubCodedError('UNKNOWN', 'Compressed secp256k1 public key must be 33 bytes');
  }

  const prefix = compressed[0];
  if (prefix !== 0x02 && prefix !== 0x03) {
    throw new XpubCodedError('UNKNOWN', 'Invalid compressed secp256k1 public key prefix');
  }

  let x = 0n;
  for (let i = 1; i < 33; i += 1) {
    x = (x << 8n) | BigInt(compressed[i]);
  }

  if (x <= 0n || x >= SECP256K1_P) {
    throw new XpubCodedError('UNKNOWN', 'secp256k1 public key x-coordinate out of field range');
  }

  const y2 = (modPow(x, 3n, SECP256K1_P) + 7n) % SECP256K1_P;
  let y = modPow(y2, SECP256K1_SQRT_EXP, SECP256K1_P);

  if ((y * y) % SECP256K1_P !== y2) {
    throw new XpubCodedError('UNKNOWN', 'Point does not lie on secp256k1 curve');
  }

  const wantOdd = prefix === 0x03;
  if (((y & 1n) === 1n) !== wantOdd) {
    y = SECP256K1_P - y;
  }

  const xHex = x.toString(16).padStart(64, '0');
  const yHex = y.toString(16).padStart(64, '0');
  return `0x04${xHex}${yHex}`;
}

function zeroBuffer(buffer: Uint8Array | null | undefined): boolean {
  if (!buffer || buffer.byteLength === 0) {
    return false;
  }
  buffer.fill(0);
  return true;
}

export function normalizeXpubMnemonic(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface DerivedXpubBundle {
  wordCount: number;
  derivationBasePath: typeof XPUB_DERIVATION_BASE_PATH;
  xpub: string;
  previewAddresses: XpubPreviewAddress[];
  zeroedBuffers: number;
}

/**
 * Pure offline Change-level (m/44'/60'/0'/0) xpub & verification address derivation.
 * Uses empty BIP-39 passphrase ("") matching One-Click Sweeper's HD vault, never exports xprv,
 * wipes internal BIP-32 private key material in Phase 1 before deriving preview addresses
 * strictly from the public-only xpub in Phase 2.
 */
export function deriveChangeLevelXpub(
  rawMnemonic: string,
  previewCount = DEFAULT_XPUB_PREVIEW_COUNT,
): DerivedXpubBundle {
  const normalized = normalizeXpubMnemonic(rawMnemonic);
  const words = normalized.split(' ').filter(Boolean);
  if (!ALLOWED_WORD_COUNTS.has(words.length)) {
    throw new XpubCodedError(
      'INVALID_MNEMONIC',
      'Recovery phrase must contain 12, 15, 18, 21, or 24 English BIP-39 words',
    );
  }
  if (!validateMnemonic(normalized, wordlist)) {
    throw new XpubCodedError(
      'INVALID_MNEMONIC',
      'Invalid BIP-39 recovery phrase checksum or unrecognized English word',
    );
  }

  const safeCount =
    Number.isInteger(previewCount) && previewCount >= 0 && previewCount <= 20
      ? previewCount
      : DEFAULT_XPUB_PREVIEW_COUNT;

  // Phase 1: Derive Change-level xpub and wipe seed + internal BIP-32 _privateKey targets immediately
  let seed: Uint8Array | null = null;
  let root: HDKey | null = null;
  let changeNode: HDKey | null = null;
  let rootWiped = false;
  let changeWiped = false;
  let zeroedBuffers = 0;
  let xpub: string;

  try {
    // Explicit empty BIP-39 passphrase ("") matching src/crypto/hd-vault.ts
    seed = mnemonicToSeedSync(normalized, '');
    root = HDKey.fromMasterSeed(seed);
    changeNode = root.derive(XPUB_DERIVATION_BASE_PATH);

    // Wipe root internal _privateKey immediately once changeNode is derived
    root.wipePrivateData();
    rootWiped = true;
    zeroedBuffers += 1;

    xpub = changeNode.publicExtendedKey;
    if (!xpub || !xpub.startsWith('xpub')) {
      throw new XpubCodedError('UNKNOWN', 'Failed to serialize public extended key (xpub)');
    }
  } finally {
    if (zeroBuffer(seed)) {
      zeroedBuffers += 1;
    }
    if (root && !rootWiped) {
      root.wipePrivateData();
      rootWiped = true;
      zeroedBuffers += 1;
    }
    if (changeNode && !changeWiped) {
      changeNode.wipePrivateData();
      changeWiped = true;
      zeroedBuffers += 1;
    }
  }

  // Phase 2: Public-only preview address derivation strictly from serialized xpub (zero private key usage)
  const publicChangeNode = HDKey.fromExtendedKey(xpub);
  const previewAddresses: XpubPreviewAddress[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const child = publicChangeNode.deriveChild(i);
    if (!child.publicKey) {
      throw new XpubCodedError('UNKNOWN', `Failed to derive verification address #${i}`);
    }
    const uncompressedPubKey = decompressSecp256k1PublicKey(child.publicKey);
    previewAddresses.push({
      index: i,
      derivationPath: `${XPUB_DERIVATION_BASE_PATH}/${i}`,
      address: publicKeyToAddress(uncompressedPubKey),
    });
  }

  return {
    wordCount: words.length,
    derivationBasePath: XPUB_DERIVATION_BASE_PATH,
    xpub,
    previewAddresses,
    zeroedBuffers,
  };
}

export function generateWalletXpub(
  wordCount: XpubWordCount,
  previewCount = DEFAULT_XPUB_PREVIEW_COUNT,
): {
  mode: 'create';
  wordCount: XpubWordCount;
  mnemonic: string;
  derivationBasePath: typeof XPUB_DERIVATION_BASE_PATH;
  xpub: string;
  previewAddresses: XpubPreviewAddress[];
  zeroedBuffers: number;
} {
  const strength = wordCount === 24 ? 256 : 128;
  const mnemonic = generateMnemonic(wordlist, strength);
  const derived = deriveChangeLevelXpub(mnemonic, previewCount);
  return {
    mode: 'create',
    wordCount,
    mnemonic,
    derivationBasePath: derived.derivationBasePath,
    xpub: derived.xpub,
    previewAddresses: derived.previewAddresses,
    zeroedBuffers: derived.zeroedBuffers,
  };
}

export function createXpubWorkerEngine(options: { post: (msg: XpubWorkerResponse) => void }) {
  const { post } = options;

  function handleMessage(req: XpubWorkerRequest): void {
    if (req.type === 'WIPE') {
      // All sensitive Uint8Array buffers and _privateKey fields are wiped inside Phase 1 finally blocks
      post({ id: req.id, type: 'WIPED', payload: { zeroedBuffers: 0 } });
      return;
    }

    try {
      if (req.type === 'CREATE_WALLET') {
        const created = generateWalletXpub(req.payload.wordCount, req.payload.previewCount);
        post({
          id: req.id,
          type: 'RESULT',
          payload: {
            mode: 'create',
            wordCount: created.wordCount,
            mnemonic: created.mnemonic,
            derivationBasePath: created.derivationBasePath,
            xpub: created.xpub,
            previewAddresses: created.previewAddresses,
          },
        });
        return;
      }

      if (req.type === 'EXTRACT_XPUB') {
        const extracted = deriveChangeLevelXpub(req.payload.mnemonic, req.payload.previewCount);
        post({
          id: req.id,
          type: 'RESULT',
          payload: {
            mode: 'extract',
            wordCount: extracted.wordCount,
            derivationBasePath: extracted.derivationBasePath,
            xpub: extracted.xpub,
            previewAddresses: extracted.previewAddresses,
          },
        });
      }
    } catch (err) {
      if (err instanceof XpubCodedError) {
        post({
          id: req.id,
          type: 'ERROR',
          payload: {
            code: err.code,
            message: sanitizeXpubErrorMessage(err.message, 'Invalid recovery phrase'),
          },
        });
        return;
      }
      post({
        id: req.id,
        type: 'ERROR',
        payload: {
          code: 'UNKNOWN',
          message: sanitizeXpubErrorMessage(err, 'Offline derivation failed'),
        },
      });
    }
  }

  return { handleMessage };
}
