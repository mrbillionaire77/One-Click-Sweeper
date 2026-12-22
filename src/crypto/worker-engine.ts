import {
  createPublicClient,
  createWalletClient,
  defineChain,
  erc20Abi,
  http,
  type Chain,
  type PublicClient,
  type Transport,
} from 'viem';
import { VolatileKeyVault, type DerivedAddressInfo } from '@/crypto/hd-vault';
import {
  FALLBACK_SCAN_CONCURRENCY,
  MULTICALL_CHUNK_SIZE,
  MULTICALL_MAX_CONCURRENCY,
} from '@/crypto/networks';
import {
  computeBufferedFeeWei,
  computeGasDeficitWei,
  computeMaxTxFeeWei,
  computeNativeSweepableAmount,
  DEFAULT_TOPUP_BUFFER_BPS,
  ERC20_SAFE_GAS_MULTIPLIER_BPS,
  pow10BigInt,
  type AssetMode,
} from '@/crypto/sweep-math';
import type {
  CheckFunderRequestPayload,
  ExecuteRequestPayload,
  ScanRequestPayload,
  SerializedRawAccount,
  WorkerErrorCode,
  WorkerRequest,
  WorkerResponse,
} from '@/crypto/worker-types';

const MULTICALL3_ETH_BALANCE_ABI = [
  {
    inputs: [{ name: 'addr', type: 'address' }],
    name: 'getEthBalance',
    outputs: [{ name: 'balance', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

const OP_STACK_GAS_PRICE_ORACLE_ADDRESS = '0x420000000000000000000000000000000000000F' as const;
const OP_STACK_GAS_PRICE_ORACLE_ABI = [
  {
    inputs: [{ name: '_unsignedTxSize', type: 'uint256' }],
    name: 'getL1FeeUpperBound',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

const ARB_GAS_INFO_ADDRESS = '0x000000000000000000000000000000000000006C' as const;
const ARB_GAS_INFO_ABI = [
  {
    inputs: [],
    name: 'getL1BaseFeeEstimate',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

const CHAINLINK_AGGREGATOR_V3_ABI = [
  {
    inputs: [],
    name: 'latestRoundData',
    outputs: [
      { name: 'roundId', type: 'uint80' },
      { name: 'answer', type: 'int256' },
      { name: 'startedAt', type: 'uint256' },
      { name: 'updatedAt', type: 'uint256' },
      { name: 'answeredInRound', type: 'uint80' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

const CHAINLINK_MAX_STALENESS_SEC = 86_400; // 24 hours max staleness
const CHAINLINK_MAX_FUTURE_SKEW_SEC = 300; // tolerate up to 5 minutes local clock skew

const BASE_CHAIN_IDS = new Set([8453, 84532]);
const ARBITRUM_CHAIN_IDS = new Set([42161, 421614]);

export interface LiveFeeQuote {
  isLegacy: boolean;
  maxFeePerGasWei: bigint;
  maxPriorityFeePerGasWei: bigint;
  gasPriceWei?: bigint;
}

export interface WorkerEngineOptions {
  post: (message: WorkerResponse) => void;
  createTransport?: (rpcUrl: string, timeoutMs: number) => Transport;
  retryDelaysMs?: number[];
  resumeReceiptTimeoutMs?: number;
  txReceiptTimeoutMs?: number;
  pollingIntervalMs?: number;
  nowSec?: () => number;
}

/**
 * Redacts any 64-hex private key / secret hex patterns and normalizes/bounds length
 * before any error message crosses the Web Worker postMessage boundary.
 */
export function sanitizeErrorMessage(
  err: unknown,
  fallback = 'Unexpected worker error',
  maxLength = 240,
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const cleaned = raw
    .replace(/0x[0-9a-fA-F]{64}/g, '[REDACTED_HEX]')
    .replace(/(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])/g, '[REDACTED_HEX]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return fallback;
  }
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

/**
 * Returns strict legacy `gasPrice` fields when the RPC does not support EIP-1559,
 * or EIP-1559 `maxFeePerGas` + `maxPriorityFeePerGas` fields otherwise.
 */
export function buildTxFeeFields(
  fees: LiveFeeQuote,
): { gasPrice: bigint } | { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint } {
  if (fees.isLegacy) {
    return { gasPrice: fees.gasPriceWei ?? fees.maxFeePerGasWei };
  }
  return {
    maxFeePerGas: fees.maxFeePerGasWei,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGasWei,
  };
}

class WorkerCodedError extends Error {
  public readonly code: WorkerErrorCode;
  public readonly expectedChainId?: number;
  public readonly actualChainId?: number;

  constructor(
    code: WorkerErrorCode,
    message: string,
    extra?: { expectedChainId?: number; actualChainId?: number },
  ) {
    super(message);
    this.code = code;
    this.expectedChainId = extra?.expectedChainId;
    this.actualChainId = extra?.actualChainId;
  }
}

type PriorTxStatus = 'confirmed' | 'reverted' | 'pending' | 'not_found' | 'rpc_error';

function isTxNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const name = 'name' in err ? String(err.name) : '';
  const msg = 'message' in err ? String(err.message).toLowerCase() : '';
  return (
    name === 'TransactionNotFoundError' ||
    name === 'TransactionReceiptNotFoundError' ||
    msg.includes('could not be found') ||
    msg.includes('transaction not found')
  );
}

/**
 * Distinguishes deterministic smart-contract execution reverts (paused token, blacklisted
 * sender, honeypot, wrong contract) from insufficient-funds / RPC gas-estimation quirks.
 * Walks viem's nested `cause` chain up to 6 levels deep.
 */
export function isContractRevertError(err: unknown): boolean {
  const nodes: Array<{ name: string; combined: string }> = [];
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth += 1) {
    const rec = current as {
      name?: unknown;
      message?: unknown;
      shortMessage?: unknown;
      details?: unknown;
      cause?: unknown;
    };
    const name = typeof rec.name === 'string' ? rec.name : '';
    const combined = [rec.message, rec.shortMessage, rec.details]
      .filter((v): v is string => typeof v === 'string')
      .join(' ')
      .toLowerCase();
    nodes.push({ name, combined });
    current = rec.cause;
  }

  // Check ContractFunctionRevertedError across the cause chain first so ERC-20
  // reverts like "transfer amount exceeds balance" are never misclassified as native gas errors.
  if (nodes.some((n) => n.name === 'ContractFunctionRevertedError')) {
    return true;
  }

  for (const { name, combined } of nodes) {
    if (
      combined.includes('insufficient funds') ||
      combined.includes('exceeds balance') ||
      combined.includes('not enough funds')
    ) {
      return false;
    }

    if (
      name === 'ExecutionRevertedError' ||
      /\bexecution reverted\b|\breverted\b|\brevert\b/.test(combined)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Inspects a previously broadcast transaction hash on batch resume before ever
 * authorizing a second broadcast. Prevents double-funding or duplicate sweeps when
 * the earlier transaction is still pending in the mempool.
 */
async function inspectPriorTransaction(
  publicClient: PublicClient,
  hash: `0x${string}`,
  timeoutMs: number,
): Promise<PriorTxStatus> {
  try {
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      timeout: timeoutMs,
      pollingInterval: Math.min(2_500, Math.max(50, Math.floor(timeoutMs / 4))),
    });
    return receipt.status === 'success' ? 'confirmed' : 'reverted';
  } catch {
    // Timed out or receipt not found yet; check live receipt and mempool tx explicitly
  }

  try {
    const latestReceipt = await publicClient.getTransactionReceipt({ hash });
    return latestReceipt.status === 'success' ? 'confirmed' : 'reverted';
  } catch (receiptErr) {
    if (!isTxNotFoundError(receiptErr)) {
      return 'rpc_error';
    }
  }

  try {
    const tx = await publicClient.getTransaction({ hash });
    return tx ? 'pending' : 'not_found';
  } catch (txErr) {
    return isTxNotFoundError(txErr) ? 'not_found' : 'rpc_error';
  }
}

/**
 * Dynamically queries live L2 L1-data fee estimation on Base (OP-Stack GasPriceOracle)
 * and Arbitrum (ArbGasInfo precompile), falling back safely to the static Wei buffer.
 */
export async function estimateLiveL1DataFee(params: {
  publicClient: PublicClient;
  chainId: number;
  assetMode: AssetMode;
  staticFallbackWei: bigint;
}): Promise<bigint> {
  const { publicClient, chainId, assetMode, staticFallbackWei } = params;

  if (BASE_CHAIN_IDS.has(chainId)) {
    try {
      // OP-Stack post-Fjord getL1FeeUpperBound(unsignedTxSize): 250 bytes for ERC-20 transfer, 150 bytes for native
      const unsignedTxSize = assetMode === 'erc20' ? 250n : 150n;
      const liveL1Fee = await publicClient.readContract({
        address: OP_STACK_GAS_PRICE_ORACLE_ADDRESS,
        abi: OP_STACK_GAS_PRICE_ORACLE_ABI,
        functionName: 'getL1FeeUpperBound',
        args: [unsignedTxSize],
      });
      if (liveL1Fee > 0n) {
        // Apply 115% buffer over live oracle upper bound to absorb short-term L1 base-fee variance
        return computeBufferedFeeWei(liveL1Fee, 11_500n);
      }
    } catch {
      return staticFallbackWei;
    }
  }

  if (ARBITRUM_CHAIN_IDS.has(chainId)) {
    try {
      const l1BaseFeeWei = await publicClient.readContract({
        address: ARB_GAS_INFO_ADDRESS,
        abi: ARB_GAS_INFO_ABI,
        functionName: 'getL1BaseFeeEstimate',
      });
      if (l1BaseFeeWei > 0n) {
        const calldataGasUnits = assetMode === 'erc20' ? 4_800n : 2_400n;
        return computeBufferedFeeWei(l1BaseFeeWei * calldataGasUnits, 11_500n);
      }
    } catch {
      return staticFallbackWei;
    }
  }

  return staticFallbackWei;
}

/**
 * Reads an on-chain Chainlink AggregatorV3 USD price feed over the user's configured RPC.
 * Applies strict sanity & staleness guards and returns undefined on any failure (silent fallback).
 */
export async function fetchChainlinkUsdPrice(params: {
  publicClient: PublicClient;
  feedAddress: `0x${string}`;
  decimals: number;
  nowSec?: number;
}): Promise<number | undefined> {
  const { publicClient, feedAddress, decimals, nowSec = Math.floor(Date.now() / 1000) } = params;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    return undefined;
  }

  try {
    const [roundId, answer, , updatedAt, answeredInRound] = await publicClient.readContract({
      address: feedAddress,
      abi: CHAINLINK_AGGREGATOR_V3_ABI,
      functionName: 'latestRoundData',
    });

    if (answer <= 0n || updatedAt <= 0n) {
      return undefined;
    }
    if (answeredInRound < roundId) {
      return undefined;
    }

    const updatedAtNum = Number(updatedAt);
    if (!Number.isFinite(updatedAtNum)) {
      return undefined;
    }
    const ageSec = nowSec - updatedAtNum;
    if (ageSec > CHAINLINK_MAX_STALENESS_SEC || ageSec < -CHAINLINK_MAX_FUTURE_SKEW_SEC) {
      return undefined;
    }

    const scale = pow10BigInt(decimals);
    const whole = answer / scale;
    const remainder = answer % scale;
    const cents = (remainder * 100n) / scale;
    const price = Number(whole) + Number(cents) / 100;
    if (!Number.isFinite(price) || price <= 0 || price >= 10_000_000) {
      return undefined;
    }
    return price;
  } catch {
    return undefined;
  }
}

async function fetchOnChainErc20Metadata(
  publicClient: PublicClient,
  tokenAddress: `0x${string}`,
): Promise<{ decimals?: number; symbol?: string }> {
  const [decimalsResult, symbolResult] = await Promise.allSettled([
    publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: 'decimals',
    }),
    publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: 'symbol',
    }),
  ]);

  let decimals: number | undefined;
  if (decimalsResult.status === 'fulfilled') {
    const dec = Number(decimalsResult.value);
    if (Number.isInteger(dec) && dec >= 0 && dec <= 18) {
      decimals = dec;
    }
  }

  let symbol: string | undefined;
  if (symbolResult.status === 'fulfilled' && typeof symbolResult.value === 'string') {
    const cleaned = symbolResult.value.trim().slice(0, 16);
    if (cleaned.length > 0) {
      symbol = cleaned;
    }
  }

  return { decimals, symbol };
}

export function createWorkerEngine(options: WorkerEngineOptions) {
  const {
    post,
    createTransport = (rpcUrl, timeoutMs) =>
      http(rpcUrl, { timeout: timeoutMs, retryCount: 2, retryDelay: 500 }),
    retryDelaysMs = [500, 1500, 3000],
    resumeReceiptTimeoutMs = 45_000,
    txReceiptTimeoutMs = 90_000,
    pollingIntervalMs,
    nowSec = () => Math.floor(Date.now() / 1000),
  } = options;

  const vault = new VolatileKeyVault();
  let isPaused = false;
  let isCancelled = false;

  const sleep = (ms: number): Promise<void> =>
    ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));

  function buildRuntimeChain(params: {
    chainId: number;
    networkName: string;
    nativeSymbol: string;
    rpcUrl: string;
    multicall3Address?: `0x${string}`;
  }): Chain {
    return defineChain({
      id: params.chainId,
      name: params.networkName,
      nativeCurrency: {
        name: params.nativeSymbol,
        symbol: params.nativeSymbol,
        decimals: 18,
      },
      rpcUrls: {
        default: { http: [params.rpcUrl] },
      },
      contracts: params.multicall3Address
        ? {
            multicall3: {
              address: params.multicall3Address,
            },
          }
        : undefined,
    });
  }

  async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (isCancelled) {
        throw new WorkerCodedError('CANCELLED', 'Operation cancelled by user');
      }
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (attempt === maxRetries) {
          break;
        }
        await sleep(retryDelaysMs[attempt] ?? retryDelaysMs[retryDelaysMs.length - 1] ?? 100);
      }
    }
    throw lastErr;
  }

  /**
   * Safeguard 4: Live eth_chainId RPC Assertion.
   */
  async function assertLiveChainId(
    publicClient: PublicClient,
    expectedChainId: number,
  ): Promise<number> {
    const actualChainId = Number(await withRetry(() => publicClient.getChainId(), 2));
    if (actualChainId !== expectedChainId) {
      throw new WorkerCodedError(
        'CHAIN_ID_MISMATCH',
        `RPC chainId mismatch: expected ${expectedChainId}, but endpoint returned ${actualChainId}.`,
        { expectedChainId, actualChainId },
      );
    }
    return actualChainId;
  }

  async function fetchLiveFees(publicClient: PublicClient): Promise<LiveFeeQuote> {
    try {
      const fees = await withRetry(() => publicClient.estimateFeesPerGas(), 1);
      if (fees.maxFeePerGas && fees.maxFeePerGas > 0n) {
        return {
          isLegacy: false,
          maxFeePerGasWei: fees.maxFeePerGas,
          maxPriorityFeePerGasWei: fees.maxPriorityFeePerGas ?? 0n,
        };
      }
    } catch {
      // Fallback to strict legacy eth_gasPrice on RPCs without EIP-1559 support
    }
    const gasPrice = await withRetry(() => publicClient.getGasPrice(), 2);
    return {
      isLegacy: true,
      maxFeePerGasWei: gasPrice,
      maxPriorityFeePerGasWei: 0n,
      gasPriceWei: gasPrice,
    };
  }

  async function runWithConcurrency<T, R>(
    items: T[],
    concurrency: number,
    workerFn: (item: T, idx: number) => Promise<R>,
  ): Promise<R[]> {
    const results = new Array<R>(items.length);
    let cursor = 0;

    async function next(): Promise<void> {
      while (cursor < items.length) {
        if (isCancelled) {
          throw new WorkerCodedError('CANCELLED', 'Scan cancelled by user');
        }
        const idx = cursor;
        cursor += 1;
        results[idx] = await workerFn(items[idx], idx);
      }
    }

    const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
    await Promise.all(runners);
    return results;
  }

  async function handleScan(id: string, payload: ScanRequestPayload): Promise<void> {
    isCancelled = false;
    isPaused = false;

    const total = payload.endIndex - payload.startIndex + 1;
    post({ id, type: 'SCAN_PROGRESS', payload: { completed: 0, total, stage: 'deriving' } });

    const trimmedMnemonic = (payload.mnemonic ?? '').trim();
    const loadedFreshSession = !(payload.reuseLoadedSession && trimmedMnemonic.length === 0);

    if (!loadedFreshSession) {
      if (!vault.isLoaded()) {
        throw new WorkerCodedError(
          'INVALID_SESSION',
          'Worker wallet session is no longer loaded. Please re-enter your recovery phrase.',
        );
      }
      if (payload.gasFunderMode === 'customKey') {
        const providedKey = (payload.gasFunderPrivateKey ?? '').trim();
        if (providedKey.length > 0) {
          vault.setCustomFunderKey(providedKey);
        } else if (!vault.hasCustomFunderKey()) {
          throw new WorkerCodedError(
            'INVALID_SESSION',
            'Custom gas funder private key is not loaded in Worker memory. Please enter it to continue.',
          );
        }
      }
    } else {
      vault.loadSession(
        trimmedMnemonic,
        payload.gasFunderMode === 'customKey' ? payload.gasFunderPrivateKey : undefined,
      );
    }

    try {
    const funderAddress =
      payload.gasFunderMode === 'customKey'
        ? vault.getCustomFunderAddress()
        : vault.deriveAddress(0).address;

    const derived: DerivedAddressInfo[] = [];
    for (let i = payload.startIndex; i <= payload.endIndex; i += 1) {
      if (isCancelled) {
        throw new WorkerCodedError('CANCELLED', 'Scan cancelled by user');
      }
      derived.push(vault.deriveAddress(i));
    }

    post({ id, type: 'SCAN_PROGRESS', payload: { completed: 0, total, stage: 'verifying_chain' } });
    const chain = buildRuntimeChain({
      chainId: payload.chainId,
      networkName: payload.networkName,
      nativeSymbol: payload.nativeSymbol,
      rpcUrl: payload.rpcUrl,
      multicall3Address: payload.useMulticall3 ? payload.multicall3Address : undefined,
    });

    const publicClient = createPublicClient({
      chain,
      transport: createTransport(payload.rpcUrl, 15_000),
    });

    // Safeguard 4: Assert live eth_chainId before scanning
    const verifiedChainId = await assertLiveChainId(publicClient, payload.chainId);

    const staticL1BufferWei = BigInt(payload.l1DataFeeBufferWei);
    const [fees, funderBalanceWei, liveL1DataFeeWei, liveNativeUsdPrice, detectedTokenMeta] =
      await Promise.all([
        fetchLiveFees(publicClient),
        withRetry(() => publicClient.getBalance({ address: funderAddress }), 2),
        estimateLiveL1DataFee({
          publicClient,
          chainId: verifiedChainId,
          assetMode: payload.assetMode,
          staticFallbackWei: staticL1BufferWei,
        }),
        payload.chainlinkNativeUsdFeed
          ? fetchChainlinkUsdPrice({
              publicClient,
              feedAddress: payload.chainlinkNativeUsdFeed.address,
              decimals: payload.chainlinkNativeUsdFeed.decimals,
              nowSec: nowSec(),
            })
          : Promise.resolve(undefined),
        payload.assetMode === 'erc20' && payload.tokenAddress && payload.readTokenMetadata
          ? fetchOnChainErc20Metadata(publicClient, payload.tokenAddress)
          : Promise.resolve<{ decimals?: number; symbol?: string }>({}),
      ]);

    let completed = 0;
    let usedMulticall3 = payload.useMulticall3;
    const accountsByIndex = new Map<number, SerializedRawAccount>();

    const chunks: DerivedAddressInfo[][] = [];
    for (let i = 0; i < derived.length; i += MULTICALL_CHUNK_SIZE) {
      chunks.push(derived.slice(i, i + MULTICALL_CHUNK_SIZE));
    }

    const scanFallback = async (items: DerivedAddressInfo[]) => {
      await runWithConcurrency(items, FALLBACK_SCAN_CONCURRENCY, async (info) => {
        const nativeBal = await withRetry(
          () => publicClient.getBalance({ address: info.address }),
          2,
        );
        let tokenBal = 0n;
        if (payload.assetMode === 'erc20' && payload.tokenAddress) {
          tokenBal = await withRetry(
            () =>
              publicClient.readContract({
                address: payload.tokenAddress!,
                abi: erc20Abi,
                functionName: 'balanceOf',
                args: [info.address],
              }),
            2,
          );
        }
        accountsByIndex.set(info.index, {
          index: info.index,
          derivationPath: info.derivationPath,
          address: info.address,
          tokenBalanceRaw: tokenBal.toString(),
          nativeBalanceRaw: nativeBal.toString(),
        });
        completed += 1;
        post({ id, type: 'SCAN_PROGRESS', payload: { completed, total, stage: 'scanning' } });
      });
    };

    if (payload.useMulticall3) {
      try {
        await runWithConcurrency(chunks, MULTICALL_MAX_CONCURRENCY, async (chunk) => {
          const nativeCalls = chunk.map((info) => ({
            address: payload.multicall3Address,
            abi: MULTICALL3_ETH_BALANCE_ABI,
            functionName: 'getEthBalance' as const,
            args: [info.address] as const,
          }));

          const tokenCalls =
            payload.assetMode === 'erc20' && payload.tokenAddress
              ? chunk.map((info) => ({
                  address: payload.tokenAddress!,
                  abi: erc20Abi,
                  functionName: 'balanceOf' as const,
                  args: [info.address] as const,
                }))
              : [];

          const expectedCount = nativeCalls.length + tokenCalls.length;
          const results = await withRetry(
            () =>
              publicClient.multicall({
                contracts: [...nativeCalls, ...tokenCalls],
                allowFailure: true,
                batchSize: 8_192,
                multicallAddress: payload.multicall3Address,
              }),
            2,
          );

          if (results.length !== expectedCount) {
            throw new Error(
              `Multicall3 returned ${results.length} results for ${expectedCount} calls`,
            );
          }

          let failedSubCalls = 0;
          const chunkRecords: SerializedRawAccount[] = [];

          for (let idx = 0; idx < chunk.length; idx += 1) {
            const info = chunk[idx];
            const nativeRes = results[idx];
            const tokenRes = tokenCalls.length > 0 ? results[chunk.length + idx] : null;

            if (!nativeRes || nativeRes.status !== 'success') {
              failedSubCalls += 1;
              continue;
            }
            if (tokenCalls.length > 0 && (!tokenRes || tokenRes.status !== 'success')) {
              failedSubCalls += 1;
              continue;
            }

            const nativeBal = nativeRes.result as bigint;
            const tokenBal = tokenRes ? (tokenRes.result as bigint) : 0n;
            chunkRecords.push({
              index: info.index,
              derivationPath: info.derivationPath,
              address: info.address,
              tokenBalanceRaw: tokenBal.toString(),
              nativeBalanceRaw: nativeBal.toString(),
            });
          }

          // Never silently turn failed Multicall3 sub-calls into 0n balances;
          // fall back to individual verified RPC calls so throttling is never mistaken for $0.
          if (failedSubCalls > 0) {
            throw new Error(
              `Multicall3 reported ${failedSubCalls} failed sub-call(s); switching to direct RPC fallback`,
            );
          }

          for (const rec of chunkRecords) {
            accountsByIndex.set(rec.index, rec);
          }
          completed += chunk.length;
          post({ id, type: 'SCAN_PROGRESS', payload: { completed, total, stage: 'scanning' } });
        });
      } catch (err) {
        if (err instanceof WorkerCodedError && err.code === 'CANCELLED') {
          throw err;
        }
        // Automatic fallback when Multicall3 is missing, reverted, or returned failed sub-calls
        usedMulticall3 = false;
        completed = 0;
        accountsByIndex.clear();
        await scanFallback(derived);
      }
    } else {
      await scanFallback(derived);
    }

    const orderedAccounts = derived.map((info) => {
      const found = accountsByIndex.get(info.index);
      if (!found) {
        throw new WorkerCodedError(
          'RPC_ERROR',
          `Missing verified balance result for derivation index ${info.index}`,
        );
      }
      return found;
    });

    post({
      id,
      type: 'SCAN_COMPLETE',
      payload: {
        verifiedChainId,
        funderAddress,
        funderBalanceWei: funderBalanceWei.toString(),
        maxFeePerGasWei: fees.maxFeePerGasWei.toString(),
        maxPriorityFeePerGasWei: fees.maxPriorityFeePerGasWei.toString(),
        l1DataFeeBufferWei: liveL1DataFeeWei.toString(),
        usedMulticall3,
        liveNativeUsdPrice,
        nativeUsdPriceSource: liveNativeUsdPrice !== undefined ? 'chainlink' : 'fallback',
        detectedTokenDecimals: detectedTokenMeta.decimals,
        detectedTokenSymbol: detectedTokenMeta.symbol,
        accounts: orderedAccounts,
      },
    });
    } catch (err) {
      // F-07: Keep worker RAM in sync with UI hasLoadedSecrets when a fresh scan fails
      if (loadedFreshSession) {
        vault.wipe();
      }
      throw err;
    }
  }

  async function handleCheckFunder(id: string, payload: CheckFunderRequestPayload): Promise<void> {
    const chain = buildRuntimeChain({
      chainId: payload.chainId,
      networkName: payload.networkName,
      nativeSymbol: payload.nativeSymbol,
      rpcUrl: payload.rpcUrl,
    });

    const publicClient = createPublicClient({
      chain,
      transport: createTransport(payload.rpcUrl, 15_000),
    });

    const verifiedChainId = await assertLiveChainId(publicClient, payload.chainId);
    const staticL1BufferWei = BigInt(payload.l1DataFeeBufferWei ?? '0');

    const [funderBalanceWei, fees, liveL1DataFeeWei] = await Promise.all([
      withRetry(() => publicClient.getBalance({ address: payload.funderAddress }), 2),
      fetchLiveFees(publicClient),
      estimateLiveL1DataFee({
        publicClient,
        chainId: verifiedChainId,
        assetMode: payload.assetMode ?? 'erc20',
        staticFallbackWei: staticL1BufferWei,
      }),
    ]);

    post({
      id,
      type: 'CHECK_FUNDER_COMPLETE',
      payload: {
        verifiedChainId,
        funderAddress: payload.funderAddress,
        funderBalanceWei: funderBalanceWei.toString(),
        maxFeePerGasWei: fees.maxFeePerGasWei.toString(),
        maxPriorityFeePerGasWei: fees.maxPriorityFeePerGasWei.toString(),
        l1DataFeeBufferWei: liveL1DataFeeWei.toString(),
      },
    });
  }

  async function handleExecute(id: string, payload: ExecuteRequestPayload): Promise<void> {
    if (!vault.isLoaded()) {
      throw new WorkerCodedError(
        'INVALID_SESSION',
        'Worker session has been wiped or not initialized. Return to Step 1 and re-scan.',
      );
    }

    isCancelled = false;
    isPaused = false;

    let completedCount = 0;
    let failedCount = 0;

    // Live RPC Execution
    const chain = buildRuntimeChain({
      chainId: payload.chainId,
      networkName: payload.networkName,
      nativeSymbol: payload.nativeSymbol,
      rpcUrl: payload.rpcUrl,
    });

    const publicClient = createPublicClient({
      chain,
      transport: createTransport(payload.rpcUrl, 20_000),
      ...(pollingIntervalMs ? { pollingInterval: pollingIntervalMs } : {}),
    });

    // Safeguard 4: Strict Live eth_chainId assertion right before signing
    const verifiedChainId = await assertLiveChainId(publicClient, payload.chainId);

    const staticL1BufferWei = BigInt(payload.l1DataFeeBufferWei);
    const [fees, effectiveL1DataFeeWei] = await Promise.all([
      fetchLiveFees(publicClient),
      estimateLiveL1DataFee({
        publicClient,
        chainId: verifiedChainId,
        assetMode: payload.assetMode,
        staticFallbackWei: staticL1BufferWei,
      }),
    ]);

    const maxGweiCapWei = BigInt(payload.maxGweiCapWei);
    if (fees.maxFeePerGasWei > maxGweiCapWei) {
      throw new WorkerCodedError(
        'GAS_PRICE_EXCEEDS_CAP',
        'Live gas price exceeds your configured MAX_GWEI ceiling. Execution halted for safety.',
      );
    }

    const txFeeFields = buildTxFeeFields(fees);
    const erc20GasLimit = BigInt(payload.erc20GasLimit);
    const nativeGasLimit = BigInt(payload.nativeGasLimit);
    const funderSource =
      payload.gasFunderMode === 'customKey'
        ? ({ kind: 'customFunder' } as const)
        : ({ kind: 'hd', index: 0 } as const);

    const syncFunderNonce = async (): Promise<number> =>
      withRetry(
        () =>
          publicClient.getTransactionCount({
            address: payload.funderAddress,
            blockTag: 'pending',
          }),
        2,
      );

    // F-10: Block self-sweep where destination treasury equals the active gas funder address
    if (payload.treasuryAddress.toLowerCase() === payload.funderAddress.toLowerCase()) {
      throw new WorkerCodedError(
        'UNKNOWN',
        'Destination treasury address cannot be the same as the active gas funder address.',
      );
    }

    // Track funder nonce sequentially and reconcile from chain after any error
    let funderNonce = await syncFunderNonce();

    for (const item of payload.items) {
      if (isCancelled || isPaused) {
        break;
      }
      if (item.initialStatus === 'DONE' || item.initialStatus === 'SKIPPED') {
        completedCount += 1;
        continue;
      }

      const isActiveFunder =
        (payload.gasFunderMode === 'index0' && item.index === 0) ||
        item.address.toLowerCase() === payload.funderAddress.toLowerCase();
      // Safeguard 1 & F-10: Never sweep the active gas funder's native balance (index0 or customKey)
      if (isActiveFunder && payload.assetMode === 'native') {
        post({
          id,
          type: 'EXECUTE_ITEM_UPDATE',
          payload: {
            index: item.index,
            address: item.address,
            status: 'SKIPPED',
            amountRaw: '0',
            gasTopUpRaw: '0',
            lastError: 'Active gas funder address excluded from native sweep',
            updatedAt: new Date().toISOString(),
          },
        });
        continue;
      }

      let gasTxHash = item.existingGasTxHash;
      let sweepTxHash = item.existingSweepTxHash;

      try {
        // First verify any previously broadcast sweepTxHash before ever broadcasting a duplicate sweep
        if (sweepTxHash) {
          const priorSweepStatus = await inspectPriorTransaction(
            publicClient,
            sweepTxHash,
            resumeReceiptTimeoutMs,
          );
          if (priorSweepStatus === 'confirmed') {
            post({
              id,
              type: 'EXECUTE_ITEM_UPDATE',
              payload: {
                index: item.index,
                address: item.address,
                status: 'DONE',
                amountRaw: item.sweepableAmountRaw,
                gasTopUpRaw: item.gasDeficitWei,
                gasTxHash,
                sweepTxHash,
                updatedAt: new Date().toISOString(),
              },
            });
            completedCount += 1;
            continue;
          }
          if (priorSweepStatus === 'pending' || priorSweepStatus === 'rpc_error') {
            failedCount += 1;
            post({
              id,
              type: 'EXECUTE_ITEM_UPDATE',
              payload: {
                index: item.index,
                address: item.address,
                status: 'SWEEP_SENT',
                amountRaw: item.sweepableAmountRaw,
                gasTopUpRaw: item.gasDeficitWei,
                gasTxHash,
                sweepTxHash,
                lastError:
                  priorSweepStatus === 'pending'
                    ? 'Previous sweep transaction is still pending in the mempool. Wait and Resume — duplicate sweep blocked.'
                    : 'Unable to verify prior sweep transaction due to RPC error. Resume later — duplicate sweep blocked.',
                updatedAt: new Date().toISOString(),
              },
            });
            continue;
          }
          // Confirmed reverted or genuinely dropped ('not_found'): safe to clear and re-evaluate
          sweepTxHash = undefined;
        }

        // Phase A: Gas Funding (ERC-20 mode only, non-funder sub-addresses only)
        let phaseAEstimatedGasLimit = erc20GasLimit;

        if (payload.assetMode === 'erc20' && !isActiveFunder) {
          let alreadyHasGas = false;

          // F-04: Inspect any previously broadcast gasTxHash unconditionally (even if status was marked FAILED)
          if (gasTxHash) {
            const priorGasStatus = await inspectPriorTransaction(
              publicClient,
              gasTxHash,
              resumeReceiptTimeoutMs,
            );
            if (priorGasStatus === 'confirmed') {
              alreadyHasGas = true;
            } else if (priorGasStatus === 'pending' || priorGasStatus === 'rpc_error') {
              // Strictly refuse to broadcast a second top-up while prior tx may still mine
              failedCount += 1;
              post({
                id,
                type: 'EXECUTE_ITEM_UPDATE',
                payload: {
                  index: item.index,
                  address: item.address,
                  status: 'GAS_SENT',
                  amountRaw: item.sweepableAmountRaw,
                  gasTopUpRaw: item.gasDeficitWei,
                  gasTxHash,
                  lastError:
                    priorGasStatus === 'pending'
                      ? 'Previous gas top-up transaction is still pending in the mempool. Wait and Resume — double-funding blocked.'
                      : 'Unable to verify prior gas top-up due to RPC error. Resume later — double-funding blocked.',
                  updatedAt: new Date().toISOString(),
                },
              });
              continue;
            }
            // Confirmed reverted or genuinely dropped ('not_found'): clear stale hash and fall through to live balance check
            if (priorGasStatus === 'reverted' || priorGasStatus === 'not_found') {
              gasTxHash = undefined;
            }
          }

          const liveSubNative = await withRetry(
            () => publicClient.getBalance({ address: item.address }),
            2,
          );

          // F-05: Pre-funding ERC-20 gas estimate — abort immediately on contract revert BEFORE sending gas;
          // only fall back to erc20GasLimit for non-revert balance/funds/RPC estimation errors.
          if (payload.tokenAddress && BigInt(item.sweepableAmountRaw) > 0n) {
            try {
              const est = await publicClient.estimateContractGas({
                account: item.address,
                address: payload.tokenAddress,
                abi: erc20Abi,
                functionName: 'transfer',
                args: [payload.treasuryAddress, BigInt(item.sweepableAmountRaw)],
              });
              if (est > phaseAEstimatedGasLimit) {
                phaseAEstimatedGasLimit = est;
              }
            } catch (estErr) {
              if (isContractRevertError(estErr)) {
                throw new Error(
                  `ERC-20 transfer reverted during pre-funding check (gas top-up aborted): ${sanitizeErrorMessage(estErr, 'execution reverted', 150)}`,
                );
              }
              phaseAEstimatedGasLimit = erc20GasLimit;
            }
          }

          const requiredSweepFee = computeMaxTxFeeWei(
            phaseAEstimatedGasLimit,
            fees.maxFeePerGasWei,
            effectiveL1DataFeeWei,
          );
          // Phase A uses 120% ceiling buffer (strictly >= Phase B's 115% execution gas limit multiplier)
          const topUpAmountWei = computeGasDeficitWei(
            liveSubNative,
            requiredSweepFee,
            DEFAULT_TOPUP_BUFFER_BPS,
          );

          if (!alreadyHasGas && topUpAmountWei > 0n) {
            post({
              id,
              type: 'EXECUTE_ITEM_UPDATE',
              payload: {
                index: item.index,
                address: item.address,
                status: 'PENDING_GAS',
                amountRaw: item.sweepableAmountRaw,
                gasTopUpRaw: topUpAmountWei.toString(),
                updatedAt: new Date().toISOString(),
              },
            });

            const sentGasHash = await vault.withSigner(funderSource, async (funderAccount) => {
              const walletClient = createWalletClient({
                account: funderAccount,
                chain,
                transport: createTransport(payload.rpcUrl, 20_000),
              });
              return walletClient.sendTransaction({
                to: item.address,
                value: topUpAmountWei,
                gas: nativeGasLimit,
                nonce: funderNonce,
                ...txFeeFields,
              });
            });

            funderNonce += 1;
            gasTxHash = sentGasHash;

            post({
              id,
              type: 'EXECUTE_ITEM_UPDATE',
              payload: {
                index: item.index,
                address: item.address,
                status: 'GAS_SENT',
                amountRaw: item.sweepableAmountRaw,
                gasTopUpRaw: topUpAmountWei.toString(),
                gasTxHash,
                updatedAt: new Date().toISOString(),
              },
            });

            const gasReceipt = await publicClient.waitForTransactionReceipt({
              hash: gasTxHash,
              timeout: txReceiptTimeoutMs,
              pollingInterval: Math.min(2_500, Math.max(50, Math.floor(txReceiptTimeoutMs / 4))),
            });
            if (gasReceipt.status !== 'success') {
              throw new Error('Gas top-up transaction reverted on-chain');
            }
          }
        }

        if (isCancelled || isPaused) {
          break;
        }

        // Phase B: Sweep Transaction (ERC-20 or Native with strict bigint nativeBalance - maxTxFee)
        let actualSweptRaw = BigInt(item.sweepableAmountRaw);

        if (payload.assetMode === 'erc20' && payload.tokenAddress) {
          const liveTokenBalance = await withRetry(
            () =>
              publicClient.readContract({
                address: payload.tokenAddress!,
                abi: erc20Abi,
                functionName: 'balanceOf',
                args: [item.address],
              }),
            2,
          );

          if (liveTokenBalance === 0n) {
            post({
              id,
              type: 'EXECUTE_ITEM_UPDATE',
              payload: {
                index: item.index,
                address: item.address,
                status: 'SKIPPED',
                amountRaw: '0',
                gasTopUpRaw: item.gasDeficitWei,
                gasTxHash,
                lastError: 'Live token balance is 0',
                updatedAt: new Date().toISOString(),
              },
            });
            continue;
          }

          actualSweptRaw = liveTokenBalance;
          const estimatedGas = await publicClient
            .estimateContractGas({
              account: item.address,
              address: payload.tokenAddress,
              abi: erc20Abi,
              functionName: 'transfer',
              args: [payload.treasuryAddress, liveTokenBalance],
            })
            .catch(() => phaseAEstimatedGasLimit);

          const safeGasLimit = computeBufferedFeeWei(estimatedGas, ERC20_SAFE_GAS_MULTIPLIER_BPS);

          const sentSweepHash = await vault.withSigner(
            { kind: 'hd', index: item.index },
            async (subAccount) => {
              const walletClient = createWalletClient({
                account: subAccount,
                chain,
                transport: createTransport(payload.rpcUrl, 20_000),
              });
              return walletClient.writeContract({
                address: payload.tokenAddress!,
                abi: erc20Abi,
                functionName: 'transfer',
                args: [payload.treasuryAddress, liveTokenBalance],
                gas: safeGasLimit,
                ...txFeeFields,
                ...(isActiveFunder ? { nonce: funderNonce } : {}),
              });
            },
          );
          if (isActiveFunder) {
            funderNonce += 1;
          }
          sweepTxHash = sentSweepHash;
        } else {
          // Native Sweep: Safeguard 2 exact bigint subtraction (nativeBalance - maxTxFee)
          const liveNativeBalance = await withRetry(
            () => publicClient.getBalance({ address: item.address }),
            2,
          );
          const exactMaxTxFee = computeMaxTxFeeWei(
            nativeGasLimit,
            fees.maxFeePerGasWei,
            effectiveL1DataFeeWei,
          );
          const exactSweepable = computeNativeSweepableAmount(liveNativeBalance, exactMaxTxFee);

          if (exactSweepable <= 0n) {
            post({
              id,
              type: 'EXECUTE_ITEM_UPDATE',
              payload: {
                index: item.index,
                address: item.address,
                status: 'SKIPPED',
                amountRaw: '0',
                gasTopUpRaw: '0',
                lastError: 'Native balance does not exceed max transaction fee',
                updatedAt: new Date().toISOString(),
              },
            });
            continue;
          }

          actualSweptRaw = exactSweepable;
          const sentSweepHash = await vault.withSigner(
            { kind: 'hd', index: item.index },
            async (subAccount) => {
              const walletClient = createWalletClient({
                account: subAccount,
                chain,
                transport: createTransport(payload.rpcUrl, 20_000),
              });
              return walletClient.sendTransaction({
                to: payload.treasuryAddress,
                value: exactSweepable,
                gas: nativeGasLimit,
                ...txFeeFields,
              });
            },
          );
          sweepTxHash = sentSweepHash;
        }

        post({
          id,
          type: 'EXECUTE_ITEM_UPDATE',
          payload: {
            index: item.index,
            address: item.address,
            status: 'SWEEP_SENT',
            amountRaw: actualSweptRaw.toString(),
            gasTopUpRaw: item.gasDeficitWei,
            gasTxHash,
            sweepTxHash,
            updatedAt: new Date().toISOString(),
          },
        });

        if (sweepTxHash) {
          const sweepReceipt = await publicClient.waitForTransactionReceipt({
            hash: sweepTxHash,
            timeout: txReceiptTimeoutMs,
            pollingInterval: Math.min(2_500, Math.max(50, Math.floor(txReceiptTimeoutMs / 4))),
          });
          if (sweepReceipt.status !== 'success') {
            throw new Error('Sweep transaction reverted on-chain');
          }
        }

        post({
          id,
          type: 'EXECUTE_ITEM_UPDATE',
          payload: {
            index: item.index,
            address: item.address,
            status: 'DONE',
            amountRaw: actualSweptRaw.toString(),
            gasTopUpRaw: item.gasDeficitWei,
            gasTxHash,
            sweepTxHash,
            updatedAt: new Date().toISOString(),
          },
        });
        completedCount += 1;
      } catch (err) {
        failedCount += 1;
        // Reconcile pending funder nonce after any broadcast or RPC error so subsequent items never collide
        try {
          funderNonce = await syncFunderNonce();
        } catch {
          // Preserve best-known nonce if RPC is completely unreachable
        }
        const errMessage = sanitizeErrorMessage(err, 'Transaction failed', 240);
        post({
          id,
          type: 'EXECUTE_ITEM_UPDATE',
          payload: {
            index: item.index,
            address: item.address,
            status: 'FAILED',
            amountRaw: item.sweepableAmountRaw,
            gasTopUpRaw: item.gasDeficitWei,
            gasTxHash,
            sweepTxHash,
            lastError: errMessage,
            updatedAt: new Date().toISOString(),
          },
        });
      }
    }

    post({
      id,
      type: 'EXECUTE_COMPLETE',
      payload: { paused: isPaused || isCancelled, completedCount, failedCount },
    });
  }

  async function handleMessage(req: WorkerRequest): Promise<void> {
    if (req.type === 'PAUSE') {
      isPaused = true;
      return;
    }
    if (req.type === 'CANCEL') {
      isCancelled = true;
      return;
    }
    if (req.type === 'WIPE') {
      isCancelled = true;
      isPaused = false;
      const zeroedBuffers = vault.wipe();
      post({ id: 'wipe', type: 'WIPED', payload: { zeroedBuffers } });
      return;
    }

    try {
      if (req.type === 'SCAN') {
        await handleScan(req.id, req.payload);
      } else if (req.type === 'CHECK_FUNDER') {
        await handleCheckFunder(req.id, req.payload);
      } else if (req.type === 'EXECUTE') {
        await handleExecute(req.id, req.payload);
      }
    } catch (err) {
      if (err instanceof WorkerCodedError) {
        post({
          id: req.id,
          type: 'ERROR',
          payload: {
            code: err.code,
            message: sanitizeErrorMessage(err, 'Worker error', 240),
            expectedChainId: err.expectedChainId,
            actualChainId: err.actualChainId,
          },
        });
        return;
      }
      post({
        id: req.id,
        type: 'ERROR',
        payload: {
          code: 'RPC_ERROR',
          message: sanitizeErrorMessage(err, 'Unexpected worker error', 240),
        },
      });
    }
  }

  return {
    handleMessage,
    isVaultLoaded: () => vault.isLoaded(),
  };
}
