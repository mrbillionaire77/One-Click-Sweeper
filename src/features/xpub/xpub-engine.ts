import { HDKey } from '@scure/bip32';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { bytesToHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import type {
  XpubErrorCode,
  XpubPreviewAddress,
  XpubWordCount,
  XpubWorkerRequest,
  XpubWorkerResponse,
} from './xpub-types';

export const XPUB_DERIVATION_BASE_PATH = "m/44'/60'/0'/0" as const;
export const DEFAULT_XPUB_PREVIEW_COUNT = 5;

const ALLOWED_WORD_COUNTS = new Set([12, 15, 18, 21, 24]);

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

/**
 * Redacts any 64-hex private key sequences or xprv strings and bounds length
 * before any error message crosses the Web Worker postMessage boundary.
 */
export function sanitizeXpubErrorMessage(
  err: unknown,
  fallback = 'Unexpected offline worker error',
  maxLength = 220,
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const cleaned = raw
    .replace(/0x[0-9a-fA-F]{64}/g, '[REDACTED_HEX]')
    .replace(/(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])/g, '[REDACTED_HEX]')
    .replace(/\bxprv[1-9A-HJ-NP-Za-km-z]{20,}\b/g, '[REDACTED_XPRV]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return fallback;
  }
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

class XpubCodedError extends Error {
  public readonly code: XpubErrorCode;

  constructor(code: XpubErrorCode, message: string) {
    super(message);
    this.code = code;
  }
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
 * and deterministically zeroes every sensitive Uint8Array buffer in finally blocks.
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

  let seed: Uint8Array | null = null;
  let root: HDKey | null = null;
  let changeNode: HDKey | null = null;
  let zeroedBuffers = 0;

  try {
    // Explicit empty BIP-39 passphrase ("") matching src/crypto/hd-vault.ts
    seed = mnemonicToSeedSync(normalized, '');
    root = HDKey.fromMasterSeed(seed);
    changeNode = root.derive(XPUB_DERIVATION_BASE_PATH);

    // Zero root extended key immediately once changeNode is derived
    if (zeroBuffer(root.privateKey)) zeroedBuffers += 1;
    if (zeroBuffer(root.chainCode)) zeroedBuffers += 1;

    const xpub = changeNode.publicExtendedKey;
    if (!xpub || !xpub.startsWith('xpub')) {
      throw new XpubCodedError('UNKNOWN', 'Failed to serialize public extended key (xpub)');
    }

    const previewAddresses: XpubPreviewAddress[] = [];
    for (let i = 0; i < safeCount; i += 1) {
      const child = changeNode.deriveChild(i);
      try {
        if (!child.privateKey) {
          throw new XpubCodedError('UNKNOWN', `Failed to derive verification address #${i}`);
        }
        const keyCopy = new Uint8Array(child.privateKey);
        try {
          const account = privateKeyToAccount(bytesToHex(keyCopy));
          previewAddresses.push({
            index: i,
            derivationPath: `${XPUB_DERIVATION_BASE_PATH}/${i}`,
            address: account.address,
          });
        } finally {
          if (zeroBuffer(keyCopy)) zeroedBuffers += 1;
        }
      } finally {
        if (zeroBuffer(child.privateKey)) zeroedBuffers += 1;
        if (zeroBuffer(child.chainCode)) zeroedBuffers += 1;
      }
    }

    return {
      wordCount: words.length,
      derivationBasePath: XPUB_DERIVATION_BASE_PATH,
      xpub,
      previewAddresses,
      zeroedBuffers,
    };
  } finally {
    if (zeroBuffer(seed)) zeroedBuffers += 1;
    if (zeroBuffer(root?.privateKey)) zeroedBuffers += 1;
    if (zeroBuffer(root?.chainCode)) zeroedBuffers += 1;
    if (zeroBuffer(changeNode?.privateKey)) zeroedBuffers += 1;
    if (zeroBuffer(changeNode?.chainCode)) zeroedBuffers += 1;
  }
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
      // All sensitive Uint8Array buffers are already zeroed immediately inside finally blocks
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
