import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { hexToBytes, bytesToHex } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { normalizeMnemonic } from '@/schemas/sweeper.schema';

const ACCOUNT_BASE_PATH = "m/44'/60'/0'/0";

export function zeroBuffer(buffer: Uint8Array | null | undefined): boolean {
  if (!buffer || buffer.byteLength === 0) {
    return false;
  }
  buffer.fill(0);
  return true;
}

export interface DerivedAddressInfo {
  index: number;
  derivationPath: string;
  address: `0x${string}`;
}

/**
 * Isolated in-memory HD wallet & funder vault intended strictly for Web Worker execution.
 * Guarantees deterministic Uint8Array.fill(0) zeroing on child key release and full wipe.
 */
export class VolatileKeyVault {
  private masterSeed: Uint8Array | null = null;
  private accountNode: HDKey | null = null;
  private customFunderKeyBytes: Uint8Array | null = null;

  public isLoaded(): boolean {
    return this.accountNode !== null;
  }

  public hasCustomFunderKey(): boolean {
    return this.customFunderKeyBytes !== null;
  }

  public setCustomFunderKey(customFunderPrivateKeyHex: string): void {
    const trimmedKey = customFunderPrivateKeyHex.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(trimmedKey)) {
      throw new Error(
        'Invalid custom gas funder private key format (expected 0x followed by 64 hex characters)',
      );
    }
    zeroBuffer(this.customFunderKeyBytes);
    this.customFunderKeyBytes = hexToBytes(trimmedKey as `0x${string}`);
  }

  public loadSession(rawMnemonic: string, customFunderPrivateKeyHex?: string): void {
    this.wipe();

    const normalized = normalizeMnemonic(rawMnemonic);
    if (!validateMnemonic(normalized, wordlist)) {
      throw new Error('Invalid BIP-39 mnemonic checksum');
    }

    const seed = mnemonicToSeedSync(normalized);
    this.masterSeed = seed;

    const root = HDKey.fromMasterSeed(seed);
    this.accountNode = root.derive(ACCOUNT_BASE_PATH);

    // Zero root extended key immediately once accountNode is derived
    zeroBuffer(root.privateKey);
    zeroBuffer(root.chainCode);

    if (customFunderPrivateKeyHex !== undefined && customFunderPrivateKeyHex.trim().length > 0) {
      const trimmedKey = customFunderPrivateKeyHex.trim();
      if (!/^0x[0-9a-fA-F]{64}$/.test(trimmedKey)) {
        this.wipe();
        throw new Error(
          'Invalid custom gas funder private key format (expected 0x followed by 64 hex characters)',
        );
      }
      this.customFunderKeyBytes = hexToBytes(trimmedKey as `0x${string}`);
    }
  }

  public deriveAddress(index: number): DerivedAddressInfo {
    if (!this.accountNode) {
      throw new Error('Vault session is not initialized');
    }
    if (!Number.isInteger(index) || index < 0) {
      throw new Error('Derivation index must be a non-negative integer');
    }

    const child = this.accountNode.deriveChild(index);
    try {
      if (!child.privateKey) {
        throw new Error(`Failed to derive key material for index ${index}`);
      }
      const keyCopy = new Uint8Array(child.privateKey);
      try {
        const account = privateKeyToAccount(bytesToHex(keyCopy));
        return {
          index,
          derivationPath: `${ACCOUNT_BASE_PATH}/${index}`,
          address: account.address,
        };
      } finally {
        zeroBuffer(keyCopy);
      }
    } finally {
      zeroBuffer(child.privateKey);
      zeroBuffer(child.chainCode);
    }
  }

  public getCustomFunderAddress(): `0x${string}` {
    if (!this.customFunderKeyBytes) {
      throw new Error('Custom gas funder private key is not loaded');
    }
    const keyCopy = new Uint8Array(this.customFunderKeyBytes);
    try {
      return privateKeyToAccount(bytesToHex(keyCopy)).address;
    } finally {
      zeroBuffer(keyCopy);
    }
  }

  /**
   * Instantiates an ephemeral viem PrivateKeyAccount for a single signing operation,
   * then immediately zeroes the raw key Uint8Array in a finally block.
   */
  public async withSigner<T>(
    source: { kind: 'hd'; index: number } | { kind: 'customFunder' },
    action: (account: PrivateKeyAccount) => Promise<T>,
  ): Promise<T> {
    if (source.kind === 'customFunder') {
      if (!this.customFunderKeyBytes) {
        throw new Error('Custom gas funder key not loaded in worker');
      }
      const keyCopy = new Uint8Array(this.customFunderKeyBytes);
      try {
        const account = privateKeyToAccount(bytesToHex(keyCopy));
        return await action(account);
      } finally {
        zeroBuffer(keyCopy);
      }
    }

    if (!this.accountNode) {
      throw new Error('HD vault not initialized in worker');
    }
    const child = this.accountNode.deriveChild(source.index);
    try {
      if (!child.privateKey) {
        throw new Error(`Missing derived private key at index ${source.index}`);
      }
      const keyCopy = new Uint8Array(child.privateKey);
      try {
        const account = privateKeyToAccount(bytesToHex(keyCopy));
        return await action(account);
      } finally {
        zeroBuffer(keyCopy);
      }
    } finally {
      zeroBuffer(child.privateKey);
      zeroBuffer(child.chainCode);
    }
  }

  /**
   * Deterministically overwrites every sensitive Uint8Array held by the vault with zeros.
   */
  public wipe(): number {
    let zeroedCount = 0;
    if (zeroBuffer(this.masterSeed)) zeroedCount += 1;
    if (zeroBuffer(this.accountNode?.privateKey)) zeroedCount += 1;
    if (zeroBuffer(this.accountNode?.chainCode)) zeroedCount += 1;
    if (zeroBuffer(this.customFunderKeyBytes)) zeroedCount += 1;

    this.masterSeed = null;
    this.accountNode = null;
    this.customFunderKeyBytes = null;
    return zeroedCount;
  }
}
