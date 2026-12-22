import { describe, expect, it, vi } from 'vitest';

vi.mock('@/crypto/sweeper.worker?worker', () => ({
  default: class MockBundledWorker {
    onmessage = null;
    onerror = null;
    onmessageerror = null;
    postMessage() {}
    terminate() {}
  },
}));

import { VolatileKeyVault, zeroBuffer } from '@/crypto/hd-vault';
import { SweeperWorkerController, type WorkerLike } from '@/crypto/worker-controller';
import type { WorkerRequest, WorkerResponse } from '@/crypto/worker-types';

const TEST_MNEMONIC = 'test test test test test test test test test test test junk';
// Well-known Hardhat/Anvil derived addresses for TEST_MNEMONIC along m/44'/60'/0'/0/i
const EXPECTED_ADDR_0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;
const EXPECTED_ADDR_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as const;
// Well-known Hardhat Account #2 private key & address (strictly for unit tests)
const TEST_CUSTOM_FUNDER_KEY =
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a';
const EXPECTED_CUSTOM_FUNDER_ADDR = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';

function createCheckFunderPayload() {
  return {
    rpcUrl: 'https://bsc-dataseed.binance.org',
    chainId: 56,
    networkName: 'BNB Smart Chain',
    nativeSymbol: 'BNB',
    funderAddress: EXPECTED_ADDR_0,
  };
}

describe('VolatileKeyVault & Worker Lifecycle Security', () => {
  it('derives standard BIP-44 EVM addresses and zeroes sensitive buffers on wipe', () => {
    const vault = new VolatileKeyVault();
    vault.loadSession(TEST_MNEMONIC);

    expect(vault.isLoaded()).toBe(true);
    expect(vault.hasCustomFunderKey()).toBe(false);
    expect(vault.deriveAddress(0).address).toBe(EXPECTED_ADDR_0);
    expect(vault.deriveAddress(1).address).toBe(EXPECTED_ADDR_1);

    const zeroedCount = vault.wipe();
    expect(zeroedCount).toBeGreaterThanOrEqual(2);
    expect(vault.isLoaded()).toBe(false);
    expect(() => vault.deriveAddress(0)).toThrow();
  });

  it('loads valid customFunderPrivateKeyHex, supports setCustomFunderKey, and throws + wipes on malformed custom key', () => {
    const vault = new VolatileKeyVault();
    vault.loadSession(TEST_MNEMONIC, TEST_CUSTOM_FUNDER_KEY);
    expect(vault.hasCustomFunderKey()).toBe(true);
    expect(vault.getCustomFunderAddress()).toBe(EXPECTED_CUSTOM_FUNDER_ADDR);
    expect(vault.wipe()).toBeGreaterThanOrEqual(3);
    expect(vault.hasCustomFunderKey()).toBe(false);

    // Non-empty malformed custom funder key MUST throw explicitly and wipe vault
    expect(() => vault.loadSession(TEST_MNEMONIC, '0xnot-a-valid-64-hex-key')).toThrow(
      /Invalid custom gas funder private key format/,
    );
    expect(vault.isLoaded()).toBe(false);

    // setCustomFunderKey on active session works cleanly
    vault.loadSession(TEST_MNEMONIC);
    vault.setCustomFunderKey(TEST_CUSTOM_FUNDER_KEY);
    expect(vault.hasCustomFunderKey()).toBe(true);
    expect(vault.getCustomFunderAddress()).toBe(EXPECTED_CUSTOM_FUNDER_ADDR);
  });

  it('zeroBuffer deterministically fills Uint8Array bytes with 0', () => {
    const secret = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x42]);
    expect(zeroBuffer(secret)).toBe(true);
    expect(Array.from(secret)).toEqual([0, 0, 0, 0, 0]);
  });

  it('SweeperWorkerController sends WIPE and calls terminate() cleanly on wipeAndTerminate', async () => {
    const sentMessages: WorkerRequest[] = [];
    let terminated = false;

    const mockWorker: WorkerLike = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg: WorkerRequest) {
        sentMessages.push(msg);
        if (msg.type === 'CHECK_FUNDER' && this.onmessage) {
          const resp: WorkerResponse = {
            id: msg.id,
            type: 'CHECK_FUNDER_COMPLETE',
            payload: {
              verifiedChainId: 56,
              funderAddress: EXPECTED_ADDR_0,
              funderBalanceWei: '500000000000000000',
              maxFeePerGasWei: '1000000000',
              maxPriorityFeePerGasWei: '100000000',
              l1DataFeeBufferWei: '0',
            },
          };
          this.onmessage({ data: resp } as MessageEvent<WorkerResponse>);
        }
      },
      terminate() {
        terminated = true;
      },
    };

    const controller = new SweeperWorkerController(() => mockWorker);
    const res = await controller.checkFunder(createCheckFunderPayload());

    expect(res.verifiedChainId).toBe(56);
    expect(controller.hasActiveWorker()).toBe(true);

    controller.wipeAndTerminate();
    expect(sentMessages.some((m) => m.type === 'WIPE')).toBe(true);
    expect(terminated).toBe(true);
    expect(controller.hasActiveWorker()).toBe(false);
  });

  it('terminates broken worker on onerror, redacts 64-hex secrets, and spawns fresh worker on next call', async () => {
    let spawnCount = 0;
    let firstTerminated = false;

    const controller = new SweeperWorkerController(() => {
      spawnCount += 1;
      const currentSpawn = spawnCount;
      const w: WorkerLike = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        postMessage(msg: WorkerRequest) {
          if (currentSpawn === 1 && this.onerror) {
            this.onerror({
              message: `Uncaught TypeError with secret ${TEST_CUSTOM_FUNDER_KEY}`,
              filename: 'https://example.com/assets/sweeper.worker-abc.js',
              lineno: 42,
            } as ErrorEvent);
            return;
          }
          if (msg.type === 'CHECK_FUNDER' && this.onmessage) {
            this.onmessage({
              data: {
                id: msg.id,
                type: 'CHECK_FUNDER_COMPLETE',
                payload: {
                  verifiedChainId: 56,
                  funderAddress: EXPECTED_ADDR_0,
                  funderBalanceWei: '1000',
                  maxFeePerGasWei: '1000000000',
                  maxPriorityFeePerGasWei: '100000000',
                  l1DataFeeBufferWei: '0',
                },
              },
            } as unknown as MessageEvent<WorkerResponse>);
          }
        },
        terminate() {
          if (currentSpawn === 1) {
            firstTerminated = true;
          }
        },
      };
      return w;
    });

    await expect(controller.checkFunder(createCheckFunderPayload())).rejects.toThrow(
      /Uncaught TypeError with secret \[REDACTED_HEX\] \(sweeper\.worker-abc\.js:42\)/,
    );
    expect(firstTerminated).toBe(true);
    expect(controller.hasActiveWorker()).toBe(false);

    // Subsequent call automatically spawns a fresh healthy worker
    const recovered = await controller.checkFunder(createCheckFunderPayload());
    expect(spawnCount).toBe(2);
    expect(recovered.verifiedChainId).toBe(56);
    expect(controller.hasActiveWorker()).toBe(true);
  });

  it('terminates and resets worker cleanly on onmessageerror', async () => {
    let terminated = false;

    const controller = new SweeperWorkerController(() => ({
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage() {
        this.onmessageerror?.({} as MessageEvent);
      },
      terminate() {
        terminated = true;
      },
    }));

    await expect(controller.checkFunder(createCheckFunderPayload())).rejects.toThrow(
      /could not be deserialized/i,
    );
    expect(terminated).toBe(true);
    expect(controller.hasActiveWorker()).toBe(false);
  });

  it('F-08: Rejects superseded in-flight request with CANCELLED when a newer request starts so UI never hangs', async () => {
    const receivedIds: string[] = [];
    let workerRef: WorkerLike | null = null;

    const controller = new SweeperWorkerController(() => {
      workerRef = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        postMessage(msg: WorkerRequest) {
          receivedIds.push(msg.id);
          // Only answer the second request immediately; the first stays in flight
          if (receivedIds.length === 2 && this.onmessage) {
            this.onmessage({
              data: {
                id: msg.id,
                type: 'CHECK_FUNDER_COMPLETE',
                payload: {
                  verifiedChainId: 56,
                  funderAddress: EXPECTED_ADDR_0,
                  funderBalanceWei: '999',
                  maxFeePerGasWei: '1000000000',
                  maxPriorityFeePerGasWei: '100000000',
                  l1DataFeeBufferWei: '0',
                },
              },
            } as unknown as MessageEvent<WorkerResponse>);
          }
        },
        terminate() {},
      };
      return workerRef;
    });

    const firstPromise = controller.checkFunder(createCheckFunderPayload());
    const secondPromise = controller.checkFunder(createCheckFunderPayload());

    await expect(firstPromise).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    const secondResult = await secondPromise;
    expect(secondResult.funderBalanceWei).toBe('999');
  });
});
