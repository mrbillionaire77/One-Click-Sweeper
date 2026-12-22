/**
 * Pure bigint financial math for One-Click Sweeper.
 *
 * Mandatory invariants enforced here:
 * 1. Strict bigint arithmetic for all Wei, Gwei, gas, and token base-unit calculations.
 * 2. Native sweep formula: sweepable = max(0n, nativeBalance - maxTxFee) including L1 data fee buffer.
 * 3. Index 0 Gas-Funder Guard: when gasFunderMode === 'index0', never self-fund index 0 and
 *    exclude index 0 from native sweeps so gas needed for other sub-addresses is never drained.
 * 4. Step 3 Pre-Flight Gas Funder Balance Check: verifies funderBalance >= totalGasTopUps + funderOwnGasFees.
 */

export type AssetMode = 'erc20' | 'native';
export type GasFunderMode = 'index0' | 'customKey';

export type DustReason =
  | 'ok'
  | 'zero_balance'
  | 'index0_funder_protected'
  | 'below_min_usd'
  | 'gas_ratio_exceeded'
  | 'insufficient_for_native_fee';

export interface DustPolicy {
  minSweepUsd: number;
  maxGwei: number;
  maxGasRatioPercent: number;
  tokenUsdPrice: number;
  nativeUsdPrice: number;
}

export interface FeeParameters {
  maxFeePerGasWei: bigint;
  erc20GasLimit: bigint;
  nativeGasLimit: bigint;
  l1DataFeeBufferWei: bigint;
  /** Gas top-up buffer in basis points (default 11000n = 110% of estimated sweep fee). */
  gasTopUpBufferBps?: bigint;
}

export interface RawScannedAccount {
  index: number;
  derivationPath: string;
  address: `0x${string}`;
  tokenBalanceRaw: bigint;
  nativeBalanceRaw: bigint;
}

export interface EvaluatedAccount extends RawScannedAccount {
  assetMode: AssetMode;
  /** Exact sweepable balance in base units (bigint). For native sweeps: max(0n, nativeBalance - maxTxFee). */
  sweepableAmountRaw: bigint;
  /** Exact max fee for the sweep tx itself (including L1 data fee buffer on L2s). */
  sweepMaxTxFeeWei: bigint;
  /** Exact missing native gas top-up needed on this sub-address (0n for native sweeps or Index 0 funder). */
  gasDeficitWei: bigint;
  /** True when the sub-address already holds enough native gas to cover its sweep tx without top-up. */
  hasSufficientGas: boolean;
  /** True when this account is Index 0 acting as the active gas funder. */
  isIndex0Funder: boolean;
  /** True when Index 0 is protected from being swept (always true for native sweeps with index0 funder). */
  isFunderProtected: boolean;
  /** Total gas cost attributable to sweeping this address (sweep tx + optional top-up tx). */
  totalAttributedGasWei: bigint;
  /** Estimated sweepable value in USD micro-units (1 USD = 1_000_000n). */
  estimatedUsdMicros: bigint;
  /** Estimated total gas cost in USD micro-units (1 USD = 1_000_000n). */
  estimatedGasUsdMicros: bigint;
  /** Gas-to-balance ratio in basis points (100n = 1.00%, 500n = 5.00%). */
  gasToBalanceBps: bigint;
  /** Dust / protection classification. */
  dustReason: DustReason;
  /** Whether the address passes all dust and funder guards for default selection. */
  isEligibleByDefault: boolean;
  /** Whether the user is allowed to manually check this address. */
  canSelect: boolean;
}

export interface PreflightFunderCheck {
  funderAddress: `0x${string}`;
  funderBalanceWei: bigint;
  /** Sum of gas top-ups sent to selected ERC-20 sub-addresses that lack native gas. */
  totalGasTopUpsWei: bigint;
  /** Number of top-up transactions the funder must broadcast. */
  topUpTxCount: number;
  /** Gas fees paid by the funder for top-up transactions + Index 0's own ERC-20 sweep if selected. */
  funderOwnGasFeesWei: bigint;
  /** Total required balance on funder = totalGasTopUpsWei + funderOwnGasFeesWei. */
  totalFunderRequiredWei: bigint;
  /** True iff funderBalanceWei >= totalFunderRequiredWei. */
  isFunderSufficient: boolean;
  /** Exact shortfall in Wei when insufficient (0n when sufficient). */
  shortfallWei: bigint;
  /** Current network maxFeePerGas in Wei. */
  currentMaxFeePerGasWei: bigint;
  /** Configured MAX_GWEI cap converted to Wei. */
  maxGweiCapWei: bigint;
  /** True iff currentMaxFeePerGasWei <= maxGweiCapWei. */
  isGasPriceWithinCap: boolean;
  /** True when destination treasuryAddress matches the active gas funder address (self-sweep guard). */
  isTreasurySameAsFunder: boolean;
  /** Combined gate: true iff funder is sufficient, gas is within cap, treasury != funder, and >= 1 address selected. */
  canExecute: boolean;
}

export const DEFAULT_TOPUP_BUFFER_BPS = 12_000n; // 120% safety buffer (>= 115% Phase B ERC-20 multiplier)
export const ERC20_SAFE_GAS_MULTIPLIER_BPS = 11_500n; // 115% safe gas limit multiplier for ERC-20 transfer
export const BPS_DENOMINATOR = 10_000n;
const USD_MICROS_SCALE = 1_000_000n;

/** Convert a non-negative decimal number (e.g. USD price or Gwei) into scaled bigint safely. */
export function decimalToScaledBigInt(value: number, decimals: number): bigint {
  if (!Number.isFinite(value) || value <= 0) {
    return 0n;
  }
  const fixed = value.toFixed(decimals);
  const [wholePart, fracPart = ''] = fixed.split('.');
  const paddedFrac = fracPart.slice(0, decimals).padEnd(decimals, '0');
  return BigInt(`${wholePart}${paddedFrac}`);
}

export function gweiNumberToWei(gwei: number): bigint {
  return decimalToScaledBigInt(gwei, 9);
}

export function pow10BigInt(exp: number): bigint {
  let result = 1n;
  for (let i = 0; i < exp; i += 1) {
    result *= 10n;
  }
  return result;
}

/**
 * Exact max transaction fee in Wei, incorporating L2 L1-data-fee buffer.
 */
export function computeMaxTxFeeWei(
  gasLimit: bigint,
  maxFeePerGasWei: bigint,
  l1DataFeeBufferWei: bigint,
): bigint {
  return gasLimit * maxFeePerGasWei + l1DataFeeBufferWei;
}

/**
 * Applies a basis-point safety buffer using strict ceiling rounding.
 */
export function computeBufferedFeeWei(
  baseFeeWei: bigint,
  bufferBps: bigint = DEFAULT_TOPUP_BUFFER_BPS,
): bigint {
  if (baseFeeWei <= 0n) {
    return 0n;
  }
  return (baseFeeWei * bufferBps + (BPS_DENOMINATOR - 1n)) / BPS_DENOMINATOR;
}

/**
 * Safeguard 2: Native sweepable balance = max(0n, nativeBalance - maxTxFee).
 */
export function computeNativeSweepableAmount(
  nativeBalanceWei: bigint,
  maxTxFeeWei: bigint,
): bigint {
  return nativeBalanceWei > maxTxFeeWei ? nativeBalanceWei - maxTxFeeWei : 0n;
}

/**
 * Computes the exact native gas delta needed on a sub-address for an ERC-20 sweep,
 * inspecting existing native gas first so we never over-fund.
 */
export function computeGasDeficitWei(
  existingNativeWei: bigint,
  requiredSweepFeeWei: bigint,
  bufferBps: bigint = DEFAULT_TOPUP_BUFFER_BPS,
): bigint {
  const bufferedTarget = computeBufferedFeeWei(requiredSweepFeeWei, bufferBps);
  if (existingNativeWei >= bufferedTarget) {
    return 0n;
  }
  return bufferedTarget - existingNativeWei;
}

/**
 * Converts a base-unit token/native bigint amount to USD micro-units (1 USD = 1_000_000n).
 */
export function amountToUsdMicros(
  amountRaw: bigint,
  decimals: number,
  usdPrice: number,
): bigint {
  if (amountRaw <= 0n || usdPrice <= 0) {
    return 0n;
  }
  const priceMicros = decimalToScaledBigInt(usdPrice, 6);
  const unitScale = pow10BigInt(decimals);
  return (amountRaw * priceMicros) / unitScale;
}

/**
 * Evaluates a single scanned account against all safeguards (Index 0 guard, native fee math,
 * existing gas check, MIN_SWEEP_USD, and gas-to-balance ratio).
 */
export function evaluateScannedAccount(params: {
  account: RawScannedAccount;
  assetMode: AssetMode;
  tokenDecimals: number;
  gasFunderMode: GasFunderMode;
  funderAddress?: `0x${string}`;
  fees: FeeParameters;
  dustPolicy: DustPolicy;
}): EvaluatedAccount {
  const {
    account,
    assetMode,
    tokenDecimals,
    gasFunderMode,
    funderAddress,
    fees,
    dustPolicy,
  } = params;
  const bufferBps = fees.gasTopUpBufferBps ?? DEFAULT_TOPUP_BUFFER_BPS;

  const isMatchingFunderAddress =
    Boolean(funderAddress) &&
    account.address.toLowerCase() === funderAddress!.toLowerCase();
  const isIndex0Funder =
    (gasFunderMode === 'index0' && account.index === 0) || isMatchingFunderAddress;
  const nativeTransferFeeWei = computeMaxTxFeeWei(
    fees.nativeGasLimit,
    fees.maxFeePerGasWei,
    fees.l1DataFeeBufferWei,
  );
  const erc20TransferFeeWei = computeMaxTxFeeWei(
    fees.erc20GasLimit,
    fees.maxFeePerGasWei,
    fees.l1DataFeeBufferWei,
  );

  // Safeguard 1 & F-10: Exclude the active gas funder address unconditionally from native sweeps
  // (both Index 0 and any colliding customKey funder) so gas needed for sweeps is never drained.
  if (isIndex0Funder && assetMode === 'native') {
    return {
      ...account,
      assetMode,
      sweepableAmountRaw: 0n,
      sweepMaxTxFeeWei: nativeTransferFeeWei,
      gasDeficitWei: 0n,
      hasSufficientGas: true,
      isIndex0Funder: true,
      isFunderProtected: true,
      totalAttributedGasWei: 0n,
      estimatedUsdMicros: 0n,
      estimatedGasUsdMicros: 0n,
      gasToBalanceBps: 0n,
      dustReason: 'index0_funder_protected',
      isEligibleByDefault: false,
      canSelect: false,
    };
  }

  let sweepableAmountRaw = 0n;
  let sweepMaxTxFeeWei = 0n;
  let gasDeficitWei = 0n;
  let hasSufficientGas = true;
  let totalAttributedGasWei = 0n;

  if (assetMode === 'native') {
    sweepMaxTxFeeWei = nativeTransferFeeWei;
    sweepableAmountRaw = computeNativeSweepableAmount(account.nativeBalanceRaw, sweepMaxTxFeeWei);
    gasDeficitWei = 0n;
    hasSufficientGas = account.nativeBalanceRaw > sweepMaxTxFeeWei;
    totalAttributedGasWei = sweepableAmountRaw > 0n ? sweepMaxTxFeeWei : 0n;
  } else {
    sweepMaxTxFeeWei = erc20TransferFeeWei;
    sweepableAmountRaw = account.tokenBalanceRaw;
    if (sweepableAmountRaw > 0n) {
      if (isIndex0Funder) {
        // Safeguard 1: Never self-fund Index 0! Index 0 uses its own native gas (with aligned safety buffer).
        const bufferedIndex0Fee = computeBufferedFeeWei(sweepMaxTxFeeWei, bufferBps);
        gasDeficitWei = 0n;
        hasSufficientGas = account.nativeBalanceRaw >= bufferedIndex0Fee;
        totalAttributedGasWei = bufferedIndex0Fee;
      } else {
        // Check existing native gas on sub-address before computing top-up delta
        gasDeficitWei = computeGasDeficitWei(
          account.nativeBalanceRaw,
          sweepMaxTxFeeWei,
          bufferBps,
        );
        hasSufficientGas = gasDeficitWei === 0n;
        // Total gas cost = sweep tx fee + (if top-up needed, funder's native send tx fee)
        totalAttributedGasWei =
          sweepMaxTxFeeWei + (gasDeficitWei > 0n ? nativeTransferFeeWei : 0n);
      }
    }
  }

  const assetDecimals = assetMode === 'native' ? 18 : tokenDecimals;
  const assetUsdPrice =
    assetMode === 'native' ? dustPolicy.nativeUsdPrice : dustPolicy.tokenUsdPrice;

  const hasAssetUsdPrice = Number.isFinite(assetUsdPrice) && assetUsdPrice > 0;
  const hasNativeUsdPrice =
    Number.isFinite(dustPolicy.nativeUsdPrice) && dustPolicy.nativeUsdPrice > 0;

  const estimatedUsdMicros = amountToUsdMicros(sweepableAmountRaw, assetDecimals, assetUsdPrice);
  const estimatedGasUsdMicros = amountToUsdMicros(
    totalAttributedGasWei,
    18,
    dustPolicy.nativeUsdPrice,
  );

  // Compute gas-to-balance ratio safely in pure bigint:
  // - Native mode uses exact unitless Wei ratio (works accurately even when USD price is 0 on Testnet/Custom).
  // - ERC-20 mode uses USD micro ratio when both asset & native USD prices are positive; otherwise 0n (unpriced).
  let gasToBalanceBps = 0n;
  if (sweepableAmountRaw > 0n && totalAttributedGasWei > 0n) {
    if (assetMode === 'native') {
      gasToBalanceBps = (totalAttributedGasWei * BPS_DENOMINATOR) / sweepableAmountRaw;
    } else if (hasAssetUsdPrice && hasNativeUsdPrice) {
      gasToBalanceBps =
        estimatedUsdMicros > 0n
          ? (estimatedGasUsdMicros * BPS_DENOMINATOR) / estimatedUsdMicros
          : 100_000n; // 1000%+ for sub-micro-dollar dust when both USD prices are known
    }
  }

  const minSweepUsdMicros = decimalToScaledBigInt(dustPolicy.minSweepUsd, 6);
  const maxGasRatioBps = decimalToScaledBigInt(dustPolicy.maxGasRatioPercent, 2);
  const canEvaluateGasRatio =
    assetMode === 'native' || (hasAssetUsdPrice && hasNativeUsdPrice);

  let dustReason: DustReason = 'ok';
  if (assetMode === 'native' && account.nativeBalanceRaw > 0n && sweepableAmountRaw === 0n) {
    dustReason = 'insufficient_for_native_fee';
  } else if (sweepableAmountRaw === 0n) {
    dustReason = 'zero_balance';
  } else if (minSweepUsdMicros > 0n && hasAssetUsdPrice && estimatedUsdMicros < minSweepUsdMicros) {
    dustReason = 'below_min_usd';
  } else if (canEvaluateGasRatio && maxGasRatioBps > 0n && gasToBalanceBps > maxGasRatioBps) {
    dustReason = 'gas_ratio_exceeded';
  }

  const canSelect = sweepableAmountRaw > 0n;
  const isEligibleByDefault = canSelect && dustReason === 'ok';

  return {
    ...account,
    assetMode,
    sweepableAmountRaw,
    sweepMaxTxFeeWei,
    gasDeficitWei,
    hasSufficientGas,
    isIndex0Funder,
    isFunderProtected: false,
    totalAttributedGasWei,
    estimatedUsdMicros,
    estimatedGasUsdMicros,
    gasToBalanceBps,
    dustReason,
    isEligibleByDefault,
    canSelect,
  };
}

/**
 * Safeguard 3: Step 3 Pre-Flight Gas Funder Balance Check.
 * Strictly verifies funderBalance >= totalGasTopUps + funderOwnGasFees in bigint Wei.
 */
export function evaluatePreflightFunderCheck(params: {
  funderAddress: `0x${string}`;
  funderBalanceWei: bigint;
  selectedAccounts: EvaluatedAccount[];
  assetMode: AssetMode;
  gasFunderMode: GasFunderMode;
  treasuryAddress?: string;
  fees: FeeParameters;
  maxGwei: number;
}): PreflightFunderCheck {
  const {
    funderAddress,
    funderBalanceWei,
    selectedAccounts,
    assetMode,
    treasuryAddress,
    fees,
    maxGwei,
  } = params;

  const bufferBps = fees.gasTopUpBufferBps ?? DEFAULT_TOPUP_BUFFER_BPS;
  const nativeTransferFeeWei = computeMaxTxFeeWei(
    fees.nativeGasLimit,
    fees.maxFeePerGasWei,
    fees.l1DataFeeBufferWei,
  );
  const erc20TransferFeeWei = computeMaxTxFeeWei(
    fees.erc20GasLimit,
    fees.maxFeePerGasWei,
    fees.l1DataFeeBufferWei,
  );
  const bufferedFunderErc20FeeWei = computeBufferedFeeWei(erc20TransferFeeWei, bufferBps);

  let totalGasTopUpsWei = 0n;
  let topUpTxCount = 0;
  let funderErc20OwnFeeWei = 0n;

  for (const acc of selectedAccounts) {
    // Safeguard 1 & F-10: Never count the active funder address as receiving a self-top-up
    if (acc.isIndex0Funder) {
      if (assetMode === 'erc20' && acc.sweepableAmountRaw > 0n) {
        funderErc20OwnFeeWei += bufferedFunderErc20FeeWei;
      }
      continue;
    }

    if (assetMode === 'erc20' && acc.gasDeficitWei > 0n) {
      totalGasTopUpsWei += acc.gasDeficitWei;
      topUpTxCount += 1;
    }
  }

  // Funder pays native transfer fee for each top-up tx, plus its own buffered ERC-20 sweep fee if selected
  const funderOwnGasFeesWei =
    BigInt(topUpTxCount) * nativeTransferFeeWei + funderErc20OwnFeeWei;

  const totalFunderRequiredWei = totalGasTopUpsWei + funderOwnGasFeesWei;
  const isFunderSufficient = funderBalanceWei >= totalFunderRequiredWei;
  const shortfallWei = isFunderSufficient ? 0n : totalFunderRequiredWei - funderBalanceWei;

  const maxGweiCapWei = gweiNumberToWei(maxGwei);
  const isGasPriceWithinCap = fees.maxFeePerGasWei <= maxGweiCapWei;

  const isTreasurySameAsFunder =
    Boolean(treasuryAddress) &&
    treasuryAddress!.trim().toLowerCase() === funderAddress.toLowerCase();

  const canExecute =
    selectedAccounts.length > 0 &&
    isFunderSufficient &&
    isGasPriceWithinCap &&
    !isTreasurySameAsFunder;

  return {
    funderAddress,
    funderBalanceWei,
    totalGasTopUpsWei,
    topUpTxCount,
    funderOwnGasFeesWei,
    totalFunderRequiredWei,
    isFunderSufficient,
    shortfallWei,
    currentMaxFeePerGasWei: fees.maxFeePerGasWei,
    maxGweiCapWei,
    isGasPriceWithinCap,
    isTreasurySameAsFunder,
    canExecute,
  };
}

export function sumBigInt(values: bigint[]): bigint {
  let total = 0n;
  for (const v of values) {
    total += v;
  }
  return total;
}

export { USD_MICROS_SCALE };
