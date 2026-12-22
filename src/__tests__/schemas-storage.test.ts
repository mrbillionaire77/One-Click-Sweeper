import { isAddress } from 'viem';
import { afterEach, describe, expect, it } from 'vitest';
import { MULTICALL3_ADDRESS, NETWORK_PRESET_LIST } from '@/crypto/networks';
import {
  applyCheckpointToForm,
  doesFormMatchCheckpoint,
  INITIAL_WIZARD_STATE,
} from '@/features/wizard/types';
import {
  clearSavedBatchCheckpoint,
  loadSavedBatchCheckpoint,
  parseImportedBatchJson,
  saveBatchCheckpoint,
} from '@/lib/batch-storage';
import {
  batchCheckpointSchema,
  httpsRpcUrlSchema,
  mnemonicSchema,
  sweepSetupSchema,
  type BatchCheckpoint,
} from '@/schemas/sweeper.schema';

const TEST_MNEMONIC = 'test test test test test test test test test test test junk';

const VALID_CHECKPOINT: BatchCheckpoint = {
  schemaVersion: 1,
  batchId: 'deadbeef01',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  networkEnv: 'mainnet',
  chainId: 8453,
  networkName: 'Base Mainnet',
  assetMode: 'erc20',
  tokenSymbol: 'USDC',
  tokenDecimals: 6,
  tokenAddress: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  treasuryAddress: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  gasFunderMode: 'index0',
  items: [
    {
      index: 1,
      derivationPath: "m/44'/60'/0'/0/1",
      address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      status: 'GAS_SENT',
      amountRaw: '50000000',
      gasTopUpRaw: '25000000000000',
      gasTxHash: `0x${'a'.repeat(64)}`,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
};

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });
  return store;
}

afterEach(() => {
  if ('window' in globalThis) {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete (globalThis as Record<string, unknown>).window;
  }
});

describe('Zod validation, zero-mockup defaults & zero-secret checkpoint boundaries', () => {
  it('INITIAL_WIZARD_STATE contains zero pre-filled secrets, mock addresses, or dryRun defaults', () => {
    expect(INITIAL_WIZARD_STATE.networkEnv).toBe('mainnet');
    expect(INITIAL_WIZARD_STATE.mnemonic).toBe('');
    expect(INITIAL_WIZARD_STATE.treasuryAddress).toBe('');
    expect(INITIAL_WIZARD_STATE.gasFunderPrivateKey).toBe('');
    expect('executionMode' in INITIAL_WIZARD_STATE).toBe(false);
  });

  it('enforces strict HTTPS RPC URLs without embedded credentials', () => {
    expect(httpsRpcUrlSchema.safeParse('https://bsc-dataseed.binance.org').success).toBe(true);
    expect(httpsRpcUrlSchema.safeParse('http://bsc-dataseed.binance.org').success).toBe(false);
    expect(httpsRpcUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(httpsRpcUrlSchema.safeParse('https://user:pass@rpc.example.com').success).toBe(false);
  });

  it('validates BIP-39 mnemonics and rejects invalid checksums', () => {
    expect(mnemonicSchema.safeParse(TEST_MNEMONIC).success).toBe(true);
    expect(mnemonicSchema.safeParse('invalid words that are not twelve').success).toBe(false);
    expect(
      mnemonicSchema.safeParse('test test test test test test test test test test test test')
        .success,
    ).toBe(false);
  });

  it('sweepSetupSchema supports reuseLoadedSession without mnemonic and allows $0 USD prices on Testnet/Custom', () => {
    const baseSetup = {
      networkEnv: 'testnet' as const,
      networkPreset: 'baseSepolia' as const,
      rpcUrl: 'https://sepolia.base.org',
      chainId: 84532,
      networkName: 'Base Sepolia',
      nativeSymbol: 'ETH',
      useMulticall3: true,
      l1DataFeeBufferWei: 0n,
      tokenPreset: 'native' as const,
      tokenSymbol: 'ETH',
      tokenDecimals: 18,
      treasuryAddress: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      mnemonic: '',
      reuseLoadedSession: true,
      startIndex: 0,
      endIndex: 10,
      gasFunderMode: 'index0' as const,
      gasFunderPrivateKey: '',
      hasLoadedCustomFunderKey: false,
      minSweepUsd: 5,
      maxGwei: 10,
      maxGasRatioPercent: 5,
      tokenUsdPrice: 0,
      nativeUsdPrice: 0,
    };

    expect(sweepSetupSchema.safeParse(baseSetup).success).toBe(true);

    // Without reuseLoadedSession, empty mnemonic must fail
    expect(
      sweepSetupSchema.safeParse({
        ...baseSetup,
        reuseLoadedSession: false,
      }).success,
    ).toBe(false);

    // Custom key mode with loaded custom key in Worker succeeds without re-entering private key
    expect(
      sweepSetupSchema.safeParse({
        ...baseSetup,
        gasFunderMode: 'customKey',
        hasLoadedCustomFunderKey: true,
      }).success,
    ).toBe(true);

    // Custom key mode without key and without loaded custom key fails
    expect(
      sweepSetupSchema.safeParse({
        ...baseSetup,
        gasFunderMode: 'customKey',
        hasLoadedCustomFunderKey: false,
      }).success,
    ).toBe(false);
  });

  it('rejects any batch checkpoint JSON attempting to smuggle secret fields (.strict())', () => {
    const tampered = JSON.stringify({
      ...VALID_CHECKPOINT,
      mnemonic: TEST_MNEMONIC,
    });

    const res = parseImportedBatchJson(tampered);
    expect(res.ok).toBe(false);
  });

  it('rejects legacy dryRun JSON imports with an explicit error', () => {
    const legacyDryRun = JSON.stringify({
      ...VALID_CHECKPOINT,
      executionMode: 'dryRun',
    });

    const res = parseImportedBatchJson(legacyDryRun);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/legacy checkpoint/i);
    }
  });

  it('accepts a valid zero-secret resumable batch checkpoint and rejects malformed JSON', () => {
    expect(batchCheckpointSchema.safeParse(VALID_CHECKPOINT).success).toBe(true);
    const roundTrip = parseImportedBatchJson(JSON.stringify(VALID_CHECKPOINT));
    expect(roundTrip.ok).toBe(true);

    const malformed = parseImportedBatchJson('{ not valid json');
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error).toContain('Malformed JSON');
    }
  });

  it('round-trips batch checkpoints through localStorage and auto-purges corrupt, tampered, or legacy dryRun entries', () => {
    const store = installMockLocalStorage();

    expect(loadSavedBatchCheckpoint()).toBeNull();
    expect(saveBatchCheckpoint(VALID_CHECKPOINT)).toBe(true);

    const loaded = loadSavedBatchCheckpoint();
    expect(loaded).toEqual(VALID_CHECKPOINT);

    // Corrupt JSON in localStorage returns null and auto-purges storage
    store.set('one-click-sweeper:batch:v1', '{broken-json');
    expect(loadSavedBatchCheckpoint()).toBeNull();
    expect(store.has('one-click-sweeper:batch:v1')).toBe(false);

    // Legacy dryRun checkpoint in localStorage returns null and auto-purges storage
    store.set(
      'one-click-sweeper:batch:v1',
      JSON.stringify({ ...VALID_CHECKPOINT, executionMode: 'dryRun' }),
    );
    expect(loadSavedBatchCheckpoint()).toBeNull();
    expect(store.has('one-click-sweeper:batch:v1')).toBe(false);

    // Tampered secret field injected directly into localStorage is rejected and auto-purged
    store.set(
      'one-click-sweeper:batch:v1',
      JSON.stringify({ ...VALID_CHECKPOINT, privateKey: `0x${'1'.repeat(64)}` }),
    );
    expect(loadSavedBatchCheckpoint()).toBeNull();
    expect(store.has('one-click-sweeper:batch:v1')).toBe(false);

    // Save again then clear
    expect(saveBatchCheckpoint(VALID_CHECKPOINT)).toBe(true);
    clearSavedBatchCheckpoint();
    expect(loadSavedBatchCheckpoint()).toBeNull();
  });

  it('F-01: EVERY hardcoded address in networks.ts passes strict EIP-55 checksum validation', () => {
    expect(isAddress(MULTICALL3_ADDRESS, { strict: true })).toBe(true);

    for (const preset of NETWORK_PRESET_LIST) {
      expect(isAddress(preset.multicall3Address, { strict: true })).toBe(true);
      if (preset.chainlinkNativeUsdFeed) {
        expect(isAddress(preset.chainlinkNativeUsdFeed.address, { strict: true })).toBe(true);
      }
      for (const token of Object.values(preset.tokens)) {
        if (token) {
          expect(isAddress(token.address, { strict: true })).toBe(true);
        }
      }
    }
  });

  it('F-14: doesFormMatchCheckpoint enforces gasFunderMode equality alongside chain, asset, and treasury', () => {
    const matchedForm = applyCheckpointToForm(INITIAL_WIZARD_STATE, VALID_CHECKPOINT);
    expect(doesFormMatchCheckpoint(matchedForm, VALID_CHECKPOINT)).toBe(true);

    // Switching gasFunderMode from index0 -> customKey must break checkpoint match
    expect(
      doesFormMatchCheckpoint(
        { ...matchedForm, gasFunderMode: 'customKey' },
        VALID_CHECKPOINT,
      ),
    ).toBe(false);
  });
});
