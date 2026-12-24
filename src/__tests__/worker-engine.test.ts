import {
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  erc20Abi,
  keccak256,
  multicall3Abi,
  parseTransaction,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import { describe, expect, it } from 'vitest';
import { MULTICALL3_ADDRESS } from '@/crypto/networks';
import {
  createWorkerEngine,
  fetchChainlinkUsdPrice,
  sanitizeErrorMessage,
} from '@/crypto/worker-engine';
import type {
  ExecuteItemUpdateData,
  ScanRequestPayload,
  WorkerResponse,
} from '@/crypto/worker-types';

const TEST_MNEMONIC = 'test test test test test test test test test test test junk';
const ADDR_0: Address = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const ADDR_1: Address = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const ADDR_2: Address = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';
const TREASURY: Address = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
const TOKEN_ADDR: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const CHAINLINK_ETH_USD_BASE: Address = '0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70';
const CUSTOM_FUNDER_KEY =
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a' as const;
const CUSTOM_FUNDER_ADDR: Address = ADDR_2;
const FIXED_NOW_SEC = 1_750_000_000;

type RpcHandler = (method: string, params: unknown[]) => Promise<unknown> | unknown;

function makeEngine(rpcHandler: RpcHandler) {
  const messages: WorkerResponse[] = [];
  const engine = createWorkerEngine({
    post: (msg) => messages.push(msg),
    createTransport: () =>
      custom(
        {
          async request({ method, params }) {
            return await rpcHandler(method, Array.isArray(params) ? params : []);
          },
        },
        { retryCount: 0 },
      ),
    retryDelaysMs: [1, 1, 1],
    resumeReceiptTimeoutMs: 60,
    txReceiptTimeoutMs: 200,
    pollingIntervalMs: 15,
    nowSec: () => FIXED_NOW_SEC,
  });
  return { engine, messages };
}

function makeBaseScanPayload(overrides: Partial<ScanRequestPayload> = {}): ScanRequestPayload {
  return {
    rpcUrl: 'https://mainnet.base.org',
    chainId: 8453,
    networkName: 'Base Mainnet',
    nativeSymbol: 'ETH',
    useMulticall3: true,
    multicall3Address: MULTICALL3_ADDRESS,
    l1DataFeeBufferWei: '15000000000000',
    erc20GasLimit: '65000',
    nativeGasLimit: '21000',
    assetMode: 'erc20',
    tokenAddress: TOKEN_ADDR,
    tokenDecimals: 6,
    mnemonic: TEST_MNEMONIC,
    startIndex: 0,
    endIndex: 2,
    gasFunderMode: 'index0',
    ...overrides,
  };
}

function makeSuccessReceipt(txHash: Hex, from: Address = ADDR_0, to: Address = TREASURY) {
  return {
    transactionHash: txHash,
    transactionIndex: '0x0',
    blockHash: `0x${'1'.repeat(64)}`,
    blockNumber: '0x10',
    from,
    to,
    cumulativeGasUsed: '0x5208',
    gasUsed: '0x5208',
    effectiveGasPrice: '0x3b9aca00',
    contractAddress: null,
    logs: [],
    logsBloom: `0x${'0'.repeat(512)}`,
    status: '0x1',
    type: '0x2',
  };
}

function makeRevertedReceipt(txHash: Hex) {
  return {
    ...makeSuccessReceipt(txHash),
    status: '0x0',
  };
}

function makeBlock(baseFeeWei = 1_000_000_000n) {
  return {
    number: '0x10',
    hash: `0x${'2'.repeat(64)}`,
    parentHash: `0x${'3'.repeat(64)}`,
    nonce: '0x0000000000000000',
    sha3Uncles: `0x${'0'.repeat(64)}`,
    logsBloom: `0x${'0'.repeat(512)}`,
    transactionsRoot: `0x${'0'.repeat(64)}`,
    stateRoot: `0x${'0'.repeat(64)}`,
    receiptsRoot: `0x${'0'.repeat(64)}`,
    miner: ADDR_0,
    difficulty: '0x0',
    totalDifficulty: '0x0',
    extraData: '0x',
    size: '0x100',
    gasLimit: '0x1c9c380',
    gasUsed: '0x0',
    timestamp: '0x65f00000',
    transactions: [],
    uncles: [],
    baseFeePerGas: toHex(baseFeeWei),
  };
}

function encodeUint256(val: bigint): Hex {
  return encodeAbiParameters([{ type: 'uint256' }], [val]);
}

function encodeChainlinkRound(params: {
  roundId: bigint;
  answer: bigint;
  startedAt: bigint;
  updatedAt: bigint;
  answeredInRound: bigint;
}): Hex {
  return encodeAbiParameters(
    [
      { type: 'uint80' },
      { type: 'int256' },
      { type: 'uint256' },
      { type: 'uint256' },
      { type: 'uint80' },
    ],
    [params.roundId, params.answer, params.startedAt, params.updatedAt, params.answeredInRound],
  );
}

/**
 * Seeds the in-Worker HD vault via a lightweight mocked live scan (no dryRun mode).
 */
async function seedSessionVault(
  engine: ReturnType<typeof createWorkerEngine>,
  messages: WorkerResponse[],
  overrides: Partial<ScanRequestPayload> = {},
) {
  await engine.handleMessage({
    id: 'init-scan',
    type: 'SCAN',
    payload: makeBaseScanPayload({
      chainId: 56,
      rpcUrl: 'https://bsc-dataseed.binance.org',
      networkName: 'BNB Smart Chain',
      nativeSymbol: 'BNB',
      useMulticall3: false,
      startIndex: 0,
      endIndex: 0,
      ...overrides,
    }),
  });
  const scanDone = messages.find((m) => m.type === 'SCAN_COMPLETE');
  expect(scanDone?.type).toBe('SCAN_COMPLETE');
  messages.length = 0;
  return scanDone;
}

describe('Worker Engine — Mocked JSON-RPC Integration & Safety Gates', () => {
  it('Safeguard 4: aborts scan with CHAIN_ID_MISMATCH when live eth_chainId differs', async () => {
    const { engine, messages } = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(56); // BSC returned when Base (8453) expected
      throw new Error(`Unexpected RPC call: ${method}`);
    });

    await engine.handleMessage({
      id: 'scan-mismatch',
      type: 'SCAN',
      payload: makeBaseScanPayload({ chainId: 8453 }),
    });

    const errMsg = messages.find((m) => m.type === 'ERROR');
    expect(errMsg).toBeDefined();
    if (errMsg && errMsg.type === 'ERROR') {
      expect(errMsg.payload.code).toBe('CHAIN_ID_MISMATCH');
      expect(errMsg.payload.expectedChainId).toBe(8453);
      expect(errMsg.payload.actualChainId).toBe(56);
    }
  });

  it('F-02: Multicall3 chunks >25 addresses (30 -> 2 chunks), reads Chainlink USD price, and queries post-Fjord getL1FeeUpperBound(250n)', async () => {
    let multicallCount = 0;
    let oracleArgSize: bigint | null = null;
    const liveOracleFee = 10_000_000_000_000n; // 0.00001 ETH
    const fjordOracleAbi = [
      {
        inputs: [{ name: '_unsignedTxSize', type: 'uint256' }],
        name: 'getL1FeeUpperBound',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
      },
    ] as const;

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(8453);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(500_000_000_000_000_000n);
      if (method === 'eth_call') {
        const callObj = params[0] as { to: string; data: Hex };
        if (callObj.to.toLowerCase() === '0x420000000000000000000000000000000000000f') {
          const decoded = decodeFunctionData({ abi: fjordOracleAbi, data: callObj.data });
          expect(decoded.functionName).toBe('getL1FeeUpperBound');
          oracleArgSize = decoded.args[0];
          return encodeUint256(liveOracleFee);
        }
        if (callObj.to.toLowerCase() === CHAINLINK_ETH_USD_BASE.toLowerCase()) {
          return encodeChainlinkRound({
            roundId: 100n,
            answer: 312_456_700_000n, // $3124.567 -> $3124.56
            startedAt: BigInt(FIXED_NOW_SEC - 120),
            updatedAt: BigInt(FIXED_NOW_SEC - 60),
            answeredInRound: 100n,
          });
        }
        if (callObj.to.toLowerCase() === MULTICALL3_ADDRESS.toLowerCase()) {
          multicallCount += 1;
          const decoded = decodeFunctionData({
            abi: multicall3Abi,
            data: callObj.data,
          });
          const calls = decoded.args[0] as ReadonlyArray<{ target: Address; callData: Hex }>;
          const results = calls.map((_, idx) => ({
            success: true,
            returnData: encodeUint256(BigInt(idx + 1) * 1_000_000n),
          }));
          return encodeFunctionResult({
            abi: multicall3Abi,
            functionName: 'aggregate3',
            result: results,
          });
        }
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await engine.handleMessage({
      id: 'scan-30',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        startIndex: 0,
        endIndex: 29,
        chainlinkNativeUsdFeed: {
          address: CHAINLINK_ETH_USD_BASE,
          decimals: 8,
        },
      }),
    });

    const done = messages.find((m) => m.type === 'SCAN_COMPLETE');
    expect(done).toBeDefined();
    expect(multicallCount).toBe(2); // 25 + 5
    expect(oracleArgSize).toBe(250n); // ERC-20 upper-bound byte size
    if (done && done.type === 'SCAN_COMPLETE') {
      expect(done.payload.usedMulticall3).toBe(true);
      expect(done.payload.accounts).toHaveLength(30);
      // 115% of liveOracleFee = 11_500_000_000_000n
      expect(done.payload.l1DataFeeBufferWei).toBe('11500000000000');
      expect(done.payload.liveNativeUsdPrice).toBe(3124.56);
      expect(done.payload.nativeUsdPriceSource).toBe('chainlink');
    }
  });

  it('F-02: Base Sepolia (84532) queries getL1FeeUpperBound(150n) for native mode while BSC Testnet (97) keeps 0n L1 data fee', async () => {
    const baseSepoliaOracleFee = 8_000_000_000_000n;
    let nativeOracleArgSize: bigint | null = null;
    const fjordOracleAbi = [
      {
        inputs: [{ name: '_unsignedTxSize', type: 'uint256' }],
        name: 'getL1FeeUpperBound',
        outputs: [{ name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
      },
    ] as const;

    const baseSepolia = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(84532);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(100_000_000_000_000_000n);
      if (method === 'eth_call') {
        const callObj = params[0] as { to: string; data: Hex };
        if (callObj.to.toLowerCase() === '0x420000000000000000000000000000000000000f') {
          const decoded = decodeFunctionData({ abi: fjordOracleAbi, data: callObj.data });
          expect(decoded.functionName).toBe('getL1FeeUpperBound');
          nativeOracleArgSize = decoded.args[0];
          return encodeUint256(baseSepoliaOracleFee);
        }
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await baseSepolia.engine.handleMessage({
      id: 'scan-base-sepolia',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        chainId: 84532,
        rpcUrl: 'https://sepolia.base.org',
        networkName: 'Base Sepolia',
        assetMode: 'native',
        tokenAddress: undefined,
        useMulticall3: false,
        startIndex: 0,
        endIndex: 0,
      }),
    });

    const baseSepoliaDone = baseSepolia.messages.find((m) => m.type === 'SCAN_COMPLETE');
    expect(baseSepoliaDone?.type).toBe('SCAN_COMPLETE');
    expect(nativeOracleArgSize).toBe(150n); // Native upper-bound byte size
    if (baseSepoliaDone?.type === 'SCAN_COMPLETE') {
      expect(baseSepoliaDone.payload.verifiedChainId).toBe(84532);
      expect(baseSepoliaDone.payload.l1DataFeeBufferWei).toBe('9200000000000'); // 115% of 8e12
      expect(baseSepoliaDone.payload.nativeUsdPriceSource).toBe('fallback');
    }

    const bscTestnet = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(97);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(100_000_000_000_000_000n);
      throw new Error(`Unhandled RPC ${method}`);
    });

    await bscTestnet.engine.handleMessage({
      id: 'scan-bsc-testnet',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        chainId: 97,
        rpcUrl: 'https://bsc-testnet-dataseed.bnbchain.org',
        networkName: 'BSC Testnet',
        nativeSymbol: 'tBNB',
        l1DataFeeBufferWei: '0',
        assetMode: 'native',
        tokenAddress: undefined,
        useMulticall3: false,
        startIndex: 0,
        endIndex: 0,
      }),
    });

    const bscTestnetDone = bscTestnet.messages.find((m) => m.type === 'SCAN_COMPLETE');
    expect(bscTestnetDone?.type).toBe('SCAN_COMPLETE');
    if (bscTestnetDone?.type === 'SCAN_COMPLETE') {
      expect(bscTestnetDone.payload.verifiedChainId).toBe(97);
      expect(bscTestnetDone.payload.l1DataFeeBufferWei).toBe('0');
    }
  });

  it('fetchChainlinkUsdPrice enforces staleness, round completeness, positive answer, and silent RPC fallback', async () => {
    const makeClient = (handler: RpcHandler) =>
      createPublicClient({
        transport: custom({
          async request({ method, params }) {
            return await handler(method, Array.isArray(params) ? params : []);
          },
        }),
      });

    // 1. Fresh valid round ($615.42)
    const valid = await fetchChainlinkUsdPrice({
      publicClient: makeClient(() =>
        encodeChainlinkRound({
          roundId: 50n,
          answer: 61_542_900_000n,
          startedAt: BigInt(FIXED_NOW_SEC - 300),
          updatedAt: BigInt(FIXED_NOW_SEC - 60),
          answeredInRound: 50n,
        }),
      ),
      feedAddress: CHAINLINK_ETH_USD_BASE,
      decimals: 8,
      nowSec: FIXED_NOW_SEC,
    });
    expect(valid).toBe(615.42);

    // 2. Stale (> 24h old) -> undefined
    const stale = await fetchChainlinkUsdPrice({
      publicClient: makeClient(() =>
        encodeChainlinkRound({
          roundId: 50n,
          answer: 61_542_900_000n,
          startedAt: BigInt(FIXED_NOW_SEC - 90_000),
          updatedAt: BigInt(FIXED_NOW_SEC - 86_401),
          answeredInRound: 50n,
        }),
      ),
      feedAddress: CHAINLINK_ETH_USD_BASE,
      decimals: 8,
      nowSec: FIXED_NOW_SEC,
    });
    expect(stale).toBeUndefined();

    // 3. Incomplete round (answeredInRound < roundId) -> undefined
    const incomplete = await fetchChainlinkUsdPrice({
      publicClient: makeClient(() =>
        encodeChainlinkRound({
          roundId: 50n,
          answer: 61_542_900_000n,
          startedAt: BigInt(FIXED_NOW_SEC - 100),
          updatedAt: BigInt(FIXED_NOW_SEC - 60),
          answeredInRound: 49n,
        }),
      ),
      feedAddress: CHAINLINK_ETH_USD_BASE,
      decimals: 8,
      nowSec: FIXED_NOW_SEC,
    });
    expect(incomplete).toBeUndefined();

    // 4. Zero/negative answer -> undefined
    const zeroAnswer = await fetchChainlinkUsdPrice({
      publicClient: makeClient(() =>
        encodeChainlinkRound({
          roundId: 50n,
          answer: 0n,
          startedAt: BigInt(FIXED_NOW_SEC - 100),
          updatedAt: BigInt(FIXED_NOW_SEC - 60),
          answeredInRound: 50n,
        }),
      ),
      feedAddress: CHAINLINK_ETH_USD_BASE,
      decimals: 8,
      nowSec: FIXED_NOW_SEC,
    });
    expect(zeroAnswer).toBeUndefined();

    // 5. RPC revert -> silent undefined (never throws)
    const rpcErr = await fetchChainlinkUsdPrice({
      publicClient: makeClient(() => {
        throw new Error('execution reverted');
      }),
      feedAddress: CHAINLINK_ETH_USD_BASE,
      decimals: 8,
      nowSec: FIXED_NOW_SEC,
    });
    expect(rpcErr).toBeUndefined();
  });

  it('auto-detects custom ERC-20 decimals() and symbol() on-chain during SCAN when readTokenMetadata is true', async () => {
    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(100_000_000_000_000_000n);
      if (method === 'eth_call') {
        const callObj = params[0] as { to: string; data: Hex };
        if (callObj.to.toLowerCase() === TOKEN_ADDR.toLowerCase()) {
          const decoded = decodeFunctionData({ abi: erc20Abi, data: callObj.data });
          if (decoded.functionName === 'decimals') {
            return encodeFunctionResult({ abi: erc20Abi, functionName: 'decimals', result: 8 });
          }
          if (decoded.functionName === 'symbol') {
            return encodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', result: 'WBTC' });
          }
          if (decoded.functionName === 'balanceOf') {
            return encodeFunctionResult({
              abi: erc20Abi,
              functionName: 'balanceOf',
              result: 250_000_000n,
            });
          }
        }
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await engine.handleMessage({
      id: 'scan-meta',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        chainId: 56,
        useMulticall3: false,
        startIndex: 0,
        endIndex: 0,
        readTokenMetadata: true,
      }),
    });

    const done = messages.find((m) => m.type === 'SCAN_COMPLETE');
    expect(done?.type).toBe('SCAN_COMPLETE');
    if (done?.type === 'SCAN_COMPLETE') {
      expect(done.payload.detectedTokenDecimals).toBe(8);
      expect(done.payload.detectedTokenSymbol).toBe('WBTC');
    }
  });

  it('supports reuseLoadedSession re-scan without re-sending mnemonic and returns INVALID_SESSION after WIPE', async () => {
    const { engine, messages } = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(100_000_000_000_000_000n);
      if (method === 'eth_call') return encodeUint256(10_000_000n);
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages);

    // Re-scan with reuseLoadedSession: true and NO mnemonic
    await engine.handleMessage({
      id: 'rescan-reuse',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        chainId: 56,
        useMulticall3: false,
        startIndex: 0,
        endIndex: 1,
        mnemonic: undefined,
        reuseLoadedSession: true,
      }),
    });

    const rescanDone = messages.find((m) => m.type === 'SCAN_COMPLETE');
    expect(rescanDone?.type).toBe('SCAN_COMPLETE');
    if (rescanDone?.type === 'SCAN_COMPLETE') {
      expect(rescanDone.payload.accounts).toHaveLength(2);
      expect(rescanDone.payload.accounts[0].address).toBe(ADDR_0);
    }

    // Now WIPE session and attempt reuseLoadedSession -> must emit INVALID_SESSION
    messages.length = 0;
    await engine.handleMessage({ id: 'wipe-1', type: 'WIPE' });
    await engine.handleMessage({
      id: 'rescan-after-wipe',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        chainId: 56,
        useMulticall3: false,
        startIndex: 0,
        endIndex: 0,
        mnemonic: undefined,
        reuseLoadedSession: true,
      }),
    });

    const err = messages.find((m) => m.type === 'ERROR');
    expect(err?.type === 'ERROR' && err.payload.code).toBe('INVALID_SESSION');
  });

  it('Multicall3 status:failure never silently returns 0n; falls back to direct RPC calls with real balances', async () => {
    let fallbackTokenCalls = 0;

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') {
        return toHex(250_000_000_000_000_000n);
      }
      if (method === 'eth_call') {
        const callObj = params[0] as { to: string; data: Hex };
        if (callObj.to.toLowerCase() === MULTICALL3_ADDRESS.toLowerCase()) {
          // Simulate one failed sub-call (status: false) inside Multicall3
          const decoded = decodeFunctionData({
            abi: multicall3Abi,
            data: callObj.data,
          });
          const calls = decoded.args[0] as ReadonlyArray<{ target: Address; callData: Hex }>;
          const results = calls.map((_, idx) => ({
            success: idx !== 1, // sub-call #1 fails!
            returnData: idx !== 1 ? encodeUint256(999n) : ('0x' as Hex),
          }));
          return encodeFunctionResult({
            abi: multicall3Abi,
            functionName: 'aggregate3',
            result: results,
          });
        }
        if (callObj.to.toLowerCase() === TOKEN_ADDR.toLowerCase()) {
          fallbackTokenCalls += 1;
          return encodeFunctionResult({
            abi: erc20Abi,
            functionName: 'balanceOf',
            result: 77_000_000n, // Real non-zero balance retrieved via direct fallback
          });
        }
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await engine.handleMessage({
      id: 'scan-mc-fail',
      type: 'SCAN',
      payload: makeBaseScanPayload({ chainId: 56, startIndex: 0, endIndex: 2 }),
    });

    const done = messages.find((m) => m.type === 'SCAN_COMPLETE');
    expect(done).toBeDefined();
    if (done && done.type === 'SCAN_COMPLETE') {
      expect(done.payload.usedMulticall3).toBe(false);
      expect(fallbackTokenCalls).toBe(3);
      expect(done.payload.accounts.every((a) => a.tokenBalanceRaw === '77000000')).toBe(true);
    }
  });

  it('handleExecute runs PENDING_GAS -> GAS_SENT -> SWEEP_SENT -> DONE, skips 0-token, and marks reverted tx FAILED', async () => {
    const rawTxs: Hex[] = [];
    const sentHashes: Hex[] = [];
    const sub1HasZeroToken = false;

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getTransactionCount') {
        const addr = (params[0] as string).toLowerCase();
        return addr === ADDR_0.toLowerCase() ? toHex(10) : toHex(0);
      }
      if (method === 'eth_getBalance') {
        const addr = (params[0] as string).toLowerCase();
        // Sub-address #1 starts with 0 native gas (needs top-up), #2 already has plenty
        return addr === ADDR_1.toLowerCase() ? toHex(0n) : toHex(500_000_000_000_000_000n);
      }
      if (method === 'eth_estimateGas') return toHex(60_000n);
      if (method === 'eth_call') {
        const callObj = params[0] as { to: string; data: Hex };
        if (callObj.to.toLowerCase() === TOKEN_ADDR.toLowerCase()) {
          const decoded = decodeFunctionData({ abi: erc20Abi, data: callObj.data });
          const holder = (decoded.args?.[0] as string).toLowerCase();
          if (holder === ADDR_1.toLowerCase()) {
            return encodeUint256(sub1HasZeroToken ? 0n : 100_000_000n);
          }
          if (holder === ADDR_2.toLowerCase()) {
            return encodeUint256(0n); // live token balance 0 -> SKIPPED
          }
          return encodeUint256(50_000_000n); // Index 0 ERC-20 -> will revert on receipt to test FAILED
        }
      }
      if (method === 'eth_sendRawTransaction') {
        const raw = params[0] as Hex;
        rawTxs.push(raw);
        const hash = keccak256(raw);
        sentHashes.push(hash);
        return hash;
      }
      if (method === 'eth_getTransactionReceipt') {
        const hash = params[0] as Hex;
        // Make the 3rd broadcast (Index 0's sweep) revert to test FAILED state
        if (hash === sentHashes[2]) {
          return makeRevertedReceipt(hash);
        }
        return makeSuccessReceipt(hash);
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages);

    await engine.handleMessage({
      id: 'exec-1',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '80000000000000',
          },
          {
            index: 2,
            derivationPath: "m/44'/60'/0'/0/2",
            address: ADDR_2,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '50000000',
            gasDeficitWei: '0',
          },
          {
            index: 0,
            derivationPath: "m/44'/60'/0'/0/0",
            address: ADDR_0,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '50000000',
            gasDeficitWei: '0',
          },
        ],
      },
    });

    const updates = messages
      .filter((m): m is Extract<WorkerResponse, { type: 'EXECUTE_ITEM_UPDATE' }> =>
        m.type === 'EXECUTE_ITEM_UPDATE',
      )
      .map((m) => m.payload);

    // Item 1 went PENDING_GAS -> GAS_SENT -> SWEEP_SENT -> DONE
    const item1Statuses = updates.filter((u) => u.index === 1).map((u) => u.status);
    expect(item1Statuses).toEqual(['PENDING_GAS', 'GAS_SENT', 'SWEEP_SENT', 'DONE']);

    // Item 2 had 0 live token balance -> SKIPPED
    const item2Statuses = updates.filter((u) => u.index === 2).map((u) => u.status);
    expect(item2Statuses).toEqual(['SKIPPED']);

    // Item 0 sweep reverted on-chain -> SWEEP_SENT -> FAILED
    const item0Statuses = updates.filter((u) => u.index === 0).map((u) => u.status);
    expect(item0Statuses).toEqual(['SWEEP_SENT', 'FAILED']);

    // Sequential funderNonce: tx #0 (gas top-up from Index 0) used nonce 10, tx #2 (Index 0 ERC-20 sweep) used nonce 11
    expect(parseTransaction(rawTxs[0]).nonce).toBe(10);
    expect(parseTransaction(rawTxs[2]).nonce).toBe(11);
  });

  it('GAS_SENT pending timeout does NOT double-fund when prior gas tx is still in mempool', async () => {
    const existingGasHash = `0x${'a'.repeat(64)}` as Hex;
    let sendRawCount = 0;

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(500_000_000_000_000_000n);
      if (method === 'eth_call') return encodeUint256(100_000_000n);
      if (method === 'eth_getTransactionCount') return toHex(5);
      if (method === 'eth_getTransactionReceipt') return null; // Not mined yet -> waitForTransactionReceipt times out
      if (method === 'eth_getTransactionByHash') {
        const hash = params[0] as Hex;
        if (hash === existingGasHash) {
          return {
            hash: existingGasHash,
            nonce: '0x4',
            blockHash: null,
            blockNumber: null,
            transactionIndex: null,
            from: ADDR_0,
            to: ADDR_1,
            value: toHex(100_000_000_000_000n),
            gas: toHex(21_000n),
            gasPrice: toHex(1_000_000_000n),
            input: '0x',
            type: '0x0',
          };
        }
        return null;
      }
      if (method === 'eth_sendRawTransaction') {
        sendRawCount += 1;
        return `0x${'f'.repeat(64)}`;
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages);

    await engine.handleMessage({
      id: 'resume-gas-pending',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'GAS_SENT',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '100000000000000',
            existingGasTxHash: existingGasHash,
          },
        ],
      },
    });

    expect(sendRawCount).toBe(0); // CRITICAL: Zero duplicate top-ups broadcast!
    const update = messages.find((m) => m.type === 'EXECUTE_ITEM_UPDATE');
    expect(update).toBeDefined();
    if (update && update.type === 'EXECUTE_ITEM_UPDATE') {
      expect(update.payload.status).toBe('GAS_SENT');
      expect(update.payload.gasTxHash).toBe(existingGasHash);
      expect(update.payload.lastError).toMatch(/double-funding blocked/i);
    }
  });

  it('SWEEP_SENT resume verifies confirmed receipt (DONE) and holds pending mempool sweep without duplicate broadcast', async () => {
    const confirmedSweepHash = `0x${'b'.repeat(64)}` as Hex;
    const pendingSweepHash = `0x${'c'.repeat(64)}` as Hex;
    let sendRawCount = 0;

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(500_000_000_000_000_000n);
      if (method === 'eth_call') return encodeUint256(100_000_000n);
      if (method === 'eth_getTransactionCount') return toHex(3);
      if (method === 'eth_getTransactionReceipt') {
        const hash = params[0] as Hex;
        if (hash === confirmedSweepHash) return makeSuccessReceipt(hash, ADDR_1, TOKEN_ADDR);
        return null;
      }
      if (method === 'eth_getTransactionByHash') {
        const hash = params[0] as Hex;
        if (hash === pendingSweepHash) {
          return {
            hash: pendingSweepHash,
            nonce: '0x0',
            blockHash: null,
            blockNumber: null,
            transactionIndex: null,
            from: ADDR_2,
            to: TOKEN_ADDR,
            value: '0x0',
            gas: toHex(65_000n),
            gasPrice: toHex(1_000_000_000n),
            input: '0x',
            type: '0x0',
          };
        }
        return null;
      }
      if (method === 'eth_sendRawTransaction') {
        sendRawCount += 1;
        return `0x${'e'.repeat(64)}`;
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages);

    await engine.handleMessage({
      id: 'resume-sweep',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'SWEEP_SENT',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '0',
            existingSweepTxHash: confirmedSweepHash,
          },
          {
            index: 2,
            derivationPath: "m/44'/60'/0'/0/2",
            address: ADDR_2,
            initialStatus: 'SWEEP_SENT',
            sweepableAmountRaw: '50000000',
            gasDeficitWei: '0',
            existingSweepTxHash: pendingSweepHash,
          },
        ],
      },
    });

    expect(sendRawCount).toBe(0);
    const updates = messages
      .filter((m): m is Extract<WorkerResponse, { type: 'EXECUTE_ITEM_UPDATE' }> =>
        m.type === 'EXECUTE_ITEM_UPDATE',
      )
      .map((m) => m.payload);

    expect(updates.find((u) => u.index === 1)?.status).toBe('DONE');
    const item2 = updates.find((u) => u.index === 2);
    expect(item2?.status).toBe('SWEEP_SENT');
    expect(item2?.lastError).toMatch(/duplicate sweep blocked/i);
  });

  it('Reconciles funderNonce via eth_getTransactionCount(pending) after broadcast error & works with customKey funder', async () => {
    let funderNonceQueryCount = 0;
    let firstTopUpFailed = false;
    const rawTxs: Hex[] = [];

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getTransactionCount') {
        const addr = (params[0] as string).toLowerCase();
        if (addr === CUSTOM_FUNDER_ADDR.toLowerCase()) {
          funderNonceQueryCount += 1;
          // Initial query returns 7; post-error reconciliation returns 9 (e.g. external tx mined)
          return funderNonceQueryCount === 1 ? toHex(7) : toHex(9);
        }
        return toHex(0);
      }
      if (method === 'eth_getBalance') return toHex(0n);
      if (method === 'eth_estimateGas') return toHex(65_000n);
      if (method === 'eth_call') return encodeUint256(100_000_000n);
      if (method === 'eth_sendRawTransaction') {
        if (!firstTopUpFailed) {
          firstTopUpFailed = true;
          throw new Error('RPC nonce too low');
        }
        const raw = params[0] as Hex;
        rawTxs.push(raw);
        return keccak256(raw);
      }
      if (method === 'eth_getTransactionReceipt') {
        return makeSuccessReceipt(params[0] as Hex);
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    // Scan using customKey funder mode
    const scanDone = await seedSessionVault(engine, messages, {
      gasFunderMode: 'customKey',
      gasFunderPrivateKey: CUSTOM_FUNDER_KEY,
    });
    expect(scanDone?.type === 'SCAN_COMPLETE' && scanDone.payload.funderAddress).toBe(
      CUSTOM_FUNDER_ADDR,
    );

    await engine.handleMessage({
      id: 'exec-custom-nonce',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'customKey',
        funderAddress: CUSTOM_FUNDER_ADDR,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 0,
            derivationPath: "m/44'/60'/0'/0/0",
            address: ADDR_0,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '78000000000000',
          },
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '78000000000000',
          },
        ],
      },
    });

    expect(funderNonceQueryCount).toBe(2); // Initial + reconciled after item 0 error
    // Item 1's top-up tx used reconciled nonce 9!
    expect(parseTransaction(rawTxs[0]).nonce).toBe(9);
  });

  it('Enforces MAX_GWEI cap in live handleExecute (GAS_PRICE_EXCEEDS_CAP) with zero txs signed', async () => {
    let sendRawCount = 0;
    const { engine, messages } = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(25_000_000_000n); // 25 Gwei base fee
      if (method === 'eth_maxPriorityFeePerGas') return toHex(2_000_000_000n);
      if (method === 'eth_getBalance') return toHex(500_000_000_000_000_000n);
      if (method === 'eth_sendRawTransaction') {
        sendRawCount += 1;
        return `0x${'1'.repeat(64)}`;
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages, { assetMode: 'native', tokenAddress: undefined });

    await engine.handleMessage({
      id: 'exec-cap',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'native',
        tokenDecimals: 18,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000', // 10 Gwei ceiling
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '100000000000000000',
            gasDeficitWei: '0',
          },
        ],
      },
    });

    expect(sendRawCount).toBe(0);
    const err = messages.find((m) => m.type === 'ERROR');
    expect(err?.type === 'ERROR' && err.payload.code).toBe('GAS_PRICE_EXCEEDS_CAP');
  });

  it('Falls back to strict legacy gasPrice (type 0) when EIP-1559 fee estimation fails', async () => {
    const rawTxs: Hex[] = [];
    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      // Force estimateFeesPerGas to fail (legacy-only RPC node without baseFeePerGas)
      if (method === 'eth_getBlockByNumber') throw new Error('EIP-1559 unsupported');
      if (method === 'eth_gasPrice') return toHex(3_000_000_000n); // 3 Gwei legacy gasPrice
      if (method === 'eth_getTransactionCount') return toHex(0);
      if (method === 'eth_getBalance') return toHex(500_000_000_000_000_000n); // 0.5 BNB
      if (method === 'eth_sendRawTransaction') {
        const raw = params[0] as Hex;
        rawTxs.push(raw);
        return keccak256(raw);
      }
      if (method === 'eth_getTransactionReceipt') return makeSuccessReceipt(params[0] as Hex);
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages, { assetMode: 'native', tokenAddress: undefined });

    await engine.handleMessage({
      id: 'exec-legacy',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'native',
        tokenDecimals: 18,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '499937000000000000',
            gasDeficitWei: '0',
          },
        ],
      },
    });

    expect(rawTxs).toHaveLength(1);
    const parsed = parseTransaction(rawTxs[0]);
    expect(parsed.type).toBe('legacy');
    expect(parsed.gasPrice).toBe(3_000_000_000n);
    expect(parsed.maxFeePerGas).toBeUndefined();
    expect(parsed.value).toBe(500_000_000_000_000_000n - 21_000n * 3_000_000_000n);

    const lastUpdate = messages
      .filter((m): m is Extract<WorkerResponse, { type: 'EXECUTE_ITEM_UPDATE' }> =>
        m.type === 'EXECUTE_ITEM_UPDATE',
      )
      .map((m) => m.payload as ExecuteItemUpdateData)
      .pop();
    expect(lastUpdate?.status).toBe('DONE');
  });

  it('sanitizeErrorMessage redacts 0x-prefixed and bare 64-hex secrets and bounds length', () => {
    const leaked = new Error(
      `Signer error for key 0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a and bare ${'ab'.repeat(32)} ${'x'.repeat(300)}`,
    );
    const safe = sanitizeErrorMessage(leaked, 'fallback', 120);
    expect(safe).not.toContain('5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a');
    expect(safe).not.toContain('ab'.repeat(32));
    expect(safe).toContain('[REDACTED_HEX]');
    expect(safe.length).toBeLessThanOrEqual(120);
  });

  it('F-04: Resuming a FAILED item that already has gasTxHash inspects mempool unconditionally and blocks double-funding', async () => {
    const existingGasHash = `0x${'d'.repeat(64)}` as Hex;
    let sendRawCount = 0;

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(0n);
      if (method === 'eth_call') return encodeUint256(100_000_000n);
      if (method === 'eth_getTransactionCount') return toHex(2);
      if (method === 'eth_getTransactionReceipt') return null; // Not mined yet
      if (method === 'eth_getTransactionByHash') {
        const hash = params[0] as Hex;
        if (hash === existingGasHash) {
          return {
            hash: existingGasHash,
            nonce: '0x1',
            blockHash: null,
            blockNumber: null,
            transactionIndex: null,
            from: ADDR_0,
            to: ADDR_1,
            value: toHex(100_000_000_000_000n),
            gas: toHex(21_000n),
            gasPrice: toHex(1_000_000_000n),
            input: '0x',
            type: '0x0',
          };
        }
        return null;
      }
      if (method === 'eth_sendRawTransaction') {
        sendRawCount += 1;
        return `0x${'f'.repeat(64)}`;
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(engine, messages);

    await engine.handleMessage({
      id: 'resume-failed-with-gas-hash',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'FAILED', // Timed-out receipt persisted FAILED alongside gasTxHash
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '100000000000000',
            existingGasTxHash: existingGasHash,
          },
        ],
      },
    });

    expect(sendRawCount).toBe(0);
    const update = messages.find((m) => m.type === 'EXECUTE_ITEM_UPDATE');
    expect(update?.type).toBe('EXECUTE_ITEM_UPDATE');
    if (update && update.type === 'EXECUTE_ITEM_UPDATE') {
      expect(update.payload.status).toBe('GAS_SENT');
      expect(update.payload.gasTxHash).toBe(existingGasHash);
      expect(update.payload.lastError).toMatch(/double-funding blocked/i);
    }
  });

  it('F-05: Phase A aborts BEFORE sending gas on ERC-20 revert, but falls back to default limit on insufficient-funds error', async () => {
    // 1) Contract revert -> abort before sending gas (0 raw txs)
    let revertSendRawCount = 0;
    const revertRun = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(0n);
      if (method === 'eth_call') return encodeUint256(100_000_000n);
      if (method === 'eth_getTransactionCount') return toHex(1);
      if (method === 'eth_estimateGas') {
        throw new Error('execution reverted: ERC20: transfer paused');
      }
      if (method === 'eth_sendRawTransaction') {
        revertSendRawCount += 1;
        return `0x${'1'.repeat(64)}`;
      }
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(revertRun.engine, revertRun.messages);
    await revertRun.engine.handleMessage({
      id: 'exec-phase-a-revert',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '78000000000000',
          },
        ],
      },
    });

    expect(revertSendRawCount).toBe(0);
    const revertUpdate = revertRun.messages.find((m) => m.type === 'EXECUTE_ITEM_UPDATE');
    expect(revertUpdate?.type === 'EXECUTE_ITEM_UPDATE' && revertUpdate.payload.status).toBe(
      'FAILED',
    );
    expect(revertUpdate?.type === 'EXECUTE_ITEM_UPDATE' && revertUpdate.payload.lastError).toMatch(
      /reverted during pre-funding/i,
    );

    // 2) Insufficient funds during estimateContractGas -> falls back to erc20GasLimit and succeeds
    const fallbackTxs: Hex[] = [];
    const fallbackRun = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(0n);
      if (method === 'eth_call') return encodeUint256(100_000_000n);
      if (method === 'eth_getTransactionCount') return toHex(1);
      if (method === 'eth_estimateGas') {
        throw new Error('insufficient funds for gas * price + value');
      }
      if (method === 'eth_sendRawTransaction') {
        const raw = params[0] as Hex;
        fallbackTxs.push(raw);
        return keccak256(raw);
      }
      if (method === 'eth_getTransactionReceipt') return makeSuccessReceipt(params[0] as Hex);
      throw new Error(`Unhandled RPC ${method}`);
    });

    await seedSessionVault(fallbackRun.engine, fallbackRun.messages);
    await fallbackRun.engine.handleMessage({
      id: 'exec-phase-a-funds-fallback',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '100000000',
            gasDeficitWei: '78000000000000',
          },
        ],
      },
    });

    expect(fallbackTxs).toHaveLength(2); // Gas top-up + ERC-20 sweep
    const lastFallbackUpdate = fallbackRun.messages
      .filter((m): m is Extract<WorkerResponse, { type: 'EXECUTE_ITEM_UPDATE' }> =>
        m.type === 'EXECUTE_ITEM_UPDATE',
      )
      .pop();
    expect(lastFallbackUpdate?.payload.status).toBe('DONE');
  });

  it('F-07: Wipes worker vault if a fresh scan fails, but preserves an already-loaded session on a failed re-scan', async () => {
    // 1) Fresh scan fails on CHAIN_ID_MISMATCH -> vault must be wiped
    const freshFail = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(56); // expected 8453
      throw new Error(`Unexpected ${method}`);
    });
    await freshFail.engine.handleMessage({
      id: 'fresh-fail',
      type: 'SCAN',
      payload: makeBaseScanPayload({ chainId: 8453 }),
    });
    expect(freshFail.engine.isVaultLoaded()).toBe(false);

    // 2) Already-loaded session fails on re-scan -> vault stays loaded
    let shouldFail = false;
    const rescanFail = makeEngine((method) => {
      if (shouldFail) return toHex(9999);
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(100_000_000_000_000_000n);
      if (method === 'eth_call') return encodeUint256(10_000_000n);
      throw new Error(`Unhandled ${method}`);
    });

    await seedSessionVault(rescanFail.engine, rescanFail.messages);
    expect(rescanFail.engine.isVaultLoaded()).toBe(true);

    shouldFail = true;
    await rescanFail.engine.handleMessage({
      id: 'rescan-fail',
      type: 'SCAN',
      payload: makeBaseScanPayload({
        chainId: 56,
        mnemonic: undefined,
        reuseLoadedSession: true,
      }),
    });
    expect(rescanFail.engine.isVaultLoaded()).toBe(true);
  });

  it('F-10: handleExecute excludes colliding customKey funder from native sweeps and blocks treasury === funder', async () => {
    let sendRawCount = 0;
    const { engine, messages } = makeEngine((method) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(1_000_000_000n);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(100_000_000n);
      if (method === 'eth_getBalance') return toHex(500_000_000_000_000_000n);
      if (method === 'eth_getTransactionCount') return toHex(0);
      if (method === 'eth_sendRawTransaction') {
        sendRawCount += 1;
        return `0x${'1'.repeat(64)}`;
      }
      throw new Error(`Unhandled ${method}`);
    });

    await seedSessionVault(engine, messages, {
      assetMode: 'native',
      tokenAddress: undefined,
      gasFunderMode: 'customKey',
      gasFunderPrivateKey: CUSTOM_FUNDER_KEY,
    });

    // 1) Colliding customKey funder (ADDR_2 = index 2) must be SKIPPED in native sweep
    await engine.handleMessage({
      id: 'exec-custom-funder-collision',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'native',
        tokenDecimals: 18,
        treasuryAddress: TREASURY,
        gasFunderMode: 'customKey',
        funderAddress: CUSTOM_FUNDER_ADDR,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 2,
            derivationPath: "m/44'/60'/0'/0/2",
            address: CUSTOM_FUNDER_ADDR,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '400000000000000000',
            gasDeficitWei: '0',
          },
        ],
      },
    });

    expect(sendRawCount).toBe(0);
    const skipUpdate = messages.find((m) => m.type === 'EXECUTE_ITEM_UPDATE');
    expect(skipUpdate?.type === 'EXECUTE_ITEM_UPDATE' && skipUpdate.payload.status).toBe('SKIPPED');

    // 2) treasuryAddress === funderAddress must abort with ERROR before signing anything
    messages.length = 0;
    await engine.handleMessage({
      id: 'exec-treasury-equals-funder',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'native',
        tokenDecimals: 18,
        treasuryAddress: CUSTOM_FUNDER_ADDR,
        gasFunderMode: 'customKey',
        funderAddress: CUSTOM_FUNDER_ADDR,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '400000000000000000',
            gasDeficitWei: '0',
          },
        ],
      },
    });

    expect(sendRawCount).toBe(0);
    const errMsg = messages.find((m) => m.type === 'ERROR');
    expect(errMsg?.type === 'ERROR' && errMsg.payload.message).toMatch(
      /treasury address cannot be the same as the active gas funder/i,
    );
  });

  it('v1.2.0 Treasury Integrity (Native): decodes signed raw tx via parseTransaction and verifies exact treasury recipient, value, and chainId', async () => {
    const nativeBalance = 1_000_000_000_000_000_000n; // 1 BNB
    const baseFeeWei = 1_000_000_000n; // 1 Gwei
    const priorityFeeWei = 100_000_000n; // 0.1 Gwei
    const capturedRawTxs: Hex[] = [];
    const sentHashes = new Set<string>();

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(56);
      if (method === 'eth_getBlockByNumber') return makeBlock(baseFeeWei);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(priorityFeeWei);
      if (method === 'eth_getBalance') return toHex(nativeBalance);
      if (method === 'eth_getTransactionCount') return toHex(7);
      if (method === 'eth_sendRawTransaction') {
        const rawTx = params[0] as Hex;
        capturedRawTxs.push(rawTx);
        const hash = keccak256(rawTx);
        sentHashes.add(hash);
        return hash;
      }
      if (method === 'eth_getTransactionReceipt') {
        const hash = params[0] as Hex;
        if (sentHashes.has(hash)) {
          return makeSuccessReceipt(hash, ADDR_1, TREASURY);
        }
        return null;
      }
      throw new Error(`Unhandled ${method}`);
    });

    await seedSessionVault(engine, messages, {
      chainId: 56,
      assetMode: 'native',
      tokenAddress: undefined,
      tokenDecimals: 18,
    });

    await engine.handleMessage({
      id: 'exec-treasury-integrity-native',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://bsc-dataseed.binance.org',
        chainId: 56,
        networkName: 'BNB Smart Chain',
        nativeSymbol: 'BNB',
        assetMode: 'native',
        tokenDecimals: 18,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '0',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: '999900000000000000',
            gasDeficitWei: '0',
          },
        ],
      },
    });

    expect(capturedRawTxs).toHaveLength(1);
    const parsed = parseTransaction(capturedRawTxs[0]);
    expect(parsed.to?.toLowerCase()).toBe(TREASURY.toLowerCase());
    expect(parsed.chainId).toBe(56);
    expect(parsed.gas).toBe(21_000n);
    expect(parsed.nonce).toBe(7);
    expect(parsed.data === undefined || parsed.data === '0x').toBe(true);

    const effectiveMaxFee = parsed.maxFeePerGas ?? parsed.gasPrice ?? 0n;
    expect(effectiveMaxFee).toBeGreaterThan(0n);
    expect(parsed.value).toBe(nativeBalance - 21_000n * effectiveMaxFee);

    const lastUpdate = messages
      .filter(
        (m): m is Extract<WorkerResponse, { type: 'EXECUTE_ITEM_UPDATE' }> =>
          m.type === 'EXECUTE_ITEM_UPDATE',
      )
      .pop();
    expect(lastUpdate?.payload.status).toBe('DONE');
  });

  it('v1.2.0 Treasury Integrity (ERC-20): decodes signed raw tx calldata via parseTransaction + decodeFunctionData and verifies exact token contract, treasury recipient, amount, and chainId', async () => {
    const tokenBalance = 250_000_000n; // 250 USDC (6 decimals)
    const ethBalance = 50_000_000_000_000_000n; // 0.05 ETH (plenty for gas, no top-up needed)
    const baseFeeWei = 100_000_000n; // 0.1 Gwei
    const priorityFeeWei = 10_000_000n;
    const capturedRawTxs: Hex[] = [];
    const sentHashes = new Set<string>();

    const { engine, messages } = makeEngine((method, params) => {
      if (method === 'eth_chainId') return toHex(8453);
      if (method === 'eth_getBlockByNumber') return makeBlock(baseFeeWei);
      if (method === 'eth_maxPriorityFeePerGas') return toHex(priorityFeeWei);
      if (method === 'eth_getBalance') return toHex(ethBalance);
      if (method === 'eth_call') return encodeUint256(tokenBalance);
      if (method === 'eth_estimateGas') return toHex(60_000n);
      if (method === 'eth_getTransactionCount') return toHex(3);
      if (method === 'eth_sendRawTransaction') {
        const rawTx = params[0] as Hex;
        capturedRawTxs.push(rawTx);
        const hash = keccak256(rawTx);
        sentHashes.add(hash);
        return hash;
      }
      if (method === 'eth_getTransactionReceipt') {
        const hash = params[0] as Hex;
        if (sentHashes.has(hash)) {
          return makeSuccessReceipt(hash, ADDR_1, TOKEN_ADDR);
        }
        return null;
      }
      throw new Error(`Unhandled ${method}`);
    });

    await seedSessionVault(engine, messages, {
      chainId: 8453,
      rpcUrl: 'https://mainnet.base.org',
      networkName: 'Base Mainnet',
      nativeSymbol: 'ETH',
      assetMode: 'erc20',
      tokenAddress: TOKEN_ADDR,
      tokenDecimals: 6,
    });

    await engine.handleMessage({
      id: 'exec-treasury-integrity-erc20',
      type: 'EXECUTE',
      payload: {
        rpcUrl: 'https://mainnet.base.org',
        chainId: 8453,
        networkName: 'Base Mainnet',
        nativeSymbol: 'ETH',
        assetMode: 'erc20',
        tokenAddress: TOKEN_ADDR,
        tokenDecimals: 6,
        treasuryAddress: TREASURY,
        gasFunderMode: 'index0',
        funderAddress: ADDR_0,
        maxGweiCapWei: '10000000000',
        erc20GasLimit: '65000',
        nativeGasLimit: '21000',
        l1DataFeeBufferWei: '15000000000000',
        items: [
          {
            index: 1,
            derivationPath: "m/44'/60'/0'/0/1",
            address: ADDR_1,
            initialStatus: 'PENDING_GAS',
            sweepableAmountRaw: tokenBalance.toString(),
            gasDeficitWei: '0',
          },
        ],
      },
    });

    expect(capturedRawTxs).toHaveLength(1);
    const parsed = parseTransaction(capturedRawTxs[0]);
    expect(parsed.to?.toLowerCase()).toBe(TOKEN_ADDR.toLowerCase());
    expect(parsed.chainId).toBe(8453);
    expect(parsed.value ?? 0n).toBe(0n);
    expect(parsed.nonce).toBe(3);
    expect(parsed.data).toBeDefined();

    const decoded = decodeFunctionData({
      abi: erc20Abi,
      data: parsed.data!,
    });
    expect(decoded.functionName).toBe('transfer');
    expect((decoded.args[0] as Address).toLowerCase()).toBe(TREASURY.toLowerCase());
    expect(decoded.args[1]).toBe(tokenBalance);

    const lastUpdate = messages
      .filter(
        (m): m is Extract<WorkerResponse, { type: 'EXECUTE_ITEM_UPDATE' }> =>
          m.type === 'EXECUTE_ITEM_UPDATE',
      )
      .pop();
    expect(lastUpdate?.payload.status).toBe('DONE');
  });
});
