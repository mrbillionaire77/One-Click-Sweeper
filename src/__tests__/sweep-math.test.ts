import { describe, expect, it } from 'vitest';
import {
  computeBufferedFeeWei,
  computeGasDeficitWei,
  computeMaxTxFeeWei,
  computeNativeSweepableAmount,
  DEFAULT_TOPUP_BUFFER_BPS,
  ERC20_SAFE_GAS_MULTIPLIER_BPS,
  evaluatePreflightFunderCheck,
  evaluateScannedAccount,
  pow10BigInt,
  type RawScannedAccount,
} from '@/crypto/sweep-math';

const ADDR_0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const;
const ADDR_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as const;
const ADDR_2 = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' as const;

describe('Strict bigint sweep math & mandatory safeguards', () => {
  it('Safeguard 2: Native sweep subtracts exact maxTxFee including L2 L1-data-fee buffer', () => {
    const gasLimit = 21_000n;
    const maxFeePerGas = 2_000_000_000n; // 2 Gwei
    const l1Buffer = 15_000_000_000_000n; // Base L1 data buffer
    const maxTxFee = computeMaxTxFeeWei(gasLimit, maxFeePerGas, l1Buffer);

    expect(maxTxFee).toBe(21_000n * 2_000_000_000n + 15_000_000_000_000n);

    const balance = 100_000_000_000_000_000n; // 0.1 ETH
    const sweepable = computeNativeSweepableAmount(balance, maxTxFee);
    expect(sweepable).toBe(balance - maxTxFee);

    // Clamps to 0n when nativeBalance <= maxTxFee so tx never fails with insufficient funds
    expect(computeNativeSweepableAmount(maxTxFee, maxTxFee)).toBe(0n);
    expect(computeNativeSweepableAmount(maxTxFee - 1n, maxTxFee)).toBe(0n);
  });

  it('Checks existing native gas on sub-address before computing 120% ceiling top-up delta', () => {
    expect(DEFAULT_TOPUP_BUFFER_BPS).toBeGreaterThanOrEqual(ERC20_SAFE_GAS_MULTIPLIER_BPS);
    const requiredFee = 100_000_000_000_000n; // 0.0001 ETH
    // 120% buffer target = 0.00012 ETH
    expect(computeGasDeficitWei(0n, requiredFee)).toBe(120_000_000_000_000n);
    // Partial existing gas -> funds only the exact delta
    expect(computeGasDeficitWei(50_000_000_000_000n, requiredFee)).toBe(70_000_000_000_000n);
    // Already gas-ready -> 0n top-up needed
    expect(computeGasDeficitWei(125_000_000_000_000n, requiredFee)).toBe(0n);
    // Ceiling rounding test for non-divisible Wei
    expect(computeBufferedFeeWei(1n, DEFAULT_TOPUP_BUFFER_BPS)).toBe(2n);
  });

  it('Safeguard 1: Index 0 Gas-Funder Guard excludes Index 0 from native sweeps & never self-funds', () => {
    const index0Account: RawScannedAccount = {
      index: 0,
      derivationPath: "m/44'/60'/0'/0/0",
      address: ADDR_0,
      tokenBalanceRaw: 50n * pow10BigInt(6), // 50 USDC
      nativeBalanceRaw: 5n * pow10BigInt(17), // 0.5 ETH
    };

    const nativeEval = evaluateScannedAccount({
      account: index0Account,
      assetMode: 'native',
      tokenDecimals: 18,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n,
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 3200,
        nativeUsdPrice: 3200,
      },
    });

    expect(nativeEval.isIndex0Funder).toBe(true);
    expect(nativeEval.isFunderProtected).toBe(true);
    expect(nativeEval.canSelect).toBe(false);
    expect(nativeEval.sweepableAmountRaw).toBe(0n);
    expect(nativeEval.dustReason).toBe('index0_funder_protected');

    const erc20Eval = evaluateScannedAccount({
      account: index0Account,
      assetMode: 'erc20',
      tokenDecimals: 6,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n,
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 1,
        nativeUsdPrice: 3200,
      },
    });

    expect(erc20Eval.isIndex0Funder).toBe(true);
    expect(erc20Eval.gasDeficitWei).toBe(0n);
    expect(erc20Eval.canSelect).toBe(true);
    expect(erc20Eval.sweepableAmountRaw).toBe(50n * pow10BigInt(6));
    // Index 0 own ERC-20 fee uses aligned 120% buffer
    expect(erc20Eval.totalAttributedGasWei).toBe(
      computeBufferedFeeWei(65_000n * 1_000_000_000n, DEFAULT_TOPUP_BUFFER_BPS),
    );
  });

  it('Classifies below_min_usd, gas_ratio_exceeded, and insufficient_for_native_fee independently', () => {
    // 1. below_min_usd
    const belowMin = evaluateScannedAccount({
      account: {
        index: 1,
        derivationPath: "m/44'/60'/0'/0/1",
        address: ADDR_1,
        tokenBalanceRaw: 2n * pow10BigInt(6), // $2 USDC
        nativeBalanceRaw: 0n,
      },
      assetMode: 'erc20',
      tokenDecimals: 6,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n,
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 1,
        nativeUsdPrice: 3200,
      },
    });
    expect(belowMin.dustReason).toBe('below_min_usd');
    expect(belowMin.isEligibleByDefault).toBe(false);
    expect(belowMin.canSelect).toBe(true);

    // 2. gas_ratio_exceeded ($10 USDC >= $5 MIN_SWEEP_USD, but high gas fee > 5% ratio)
    const highGasRatio = evaluateScannedAccount({
      account: {
        index: 2,
        derivationPath: "m/44'/60'/0'/0/2",
        address: ADDR_2,
        tokenBalanceRaw: 10n * pow10BigInt(6), // $10 USDC
        nativeBalanceRaw: 0n,
      },
      assetMode: 'erc20',
      tokenDecimals: 6,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 10_000_000_000n, // 10 Gwei * 86k gas = 0.00086 ETH (~$2.75 = 27.5% > 5%)
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 20,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 1,
        nativeUsdPrice: 3200,
      },
    });
    expect(highGasRatio.dustReason).toBe('gas_ratio_exceeded');
    expect(highGasRatio.gasToBalanceBps).toBeGreaterThan(500n);
    expect(highGasRatio.isEligibleByDefault).toBe(false);
    expect(highGasRatio.canSelect).toBe(true);

    // 3. insufficient_for_native_fee (non-zero native balance <= maxTxFee)
    const insufficientNative = evaluateScannedAccount({
      account: {
        index: 1,
        derivationPath: "m/44'/60'/0'/0/1",
        address: ADDR_1,
        tokenBalanceRaw: 0n,
        nativeBalanceRaw: 10_000_000_000_000n, // 0.00001 ETH < 0.000021 ETH fee
      },
      assetMode: 'native',
      tokenDecimals: 18,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n, // 1 Gwei -> 21,000 Gwei = 0.000021 ETH
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 3200,
        nativeUsdPrice: 3200,
      },
    });
    expect(insufficientNative.dustReason).toBe('insufficient_for_native_fee');
    expect(insufficientNative.sweepableAmountRaw).toBe(0n);
    expect(insufficientNative.canSelect).toBe(false);
  });

  it('Safeguard 3: Step 3 Pre-Flight Check blocks underfunded funder, aligns Index 0 ERC-20 own-fee, and enforces MAX_GWEI cap', () => {
    const fees = {
      maxFeePerGasWei: 5_000_000_000n, // 5 Gwei
      erc20GasLimit: 65_000n,
      nativeGasLimit: 21_000n,
      l1DataFeeBufferWei: 15_000_000_000_000n,
    };

    const index0Erc20 = evaluateScannedAccount({
      account: {
        index: 0,
        derivationPath: "m/44'/60'/0'/0/0",
        address: ADDR_0,
        tokenBalanceRaw: 100n * pow10BigInt(6),
        nativeBalanceRaw: 10n * pow10BigInt(16),
      },
      assetMode: 'erc20',
      tokenDecimals: 6,
      gasFunderMode: 'index0',
      fees,
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 1,
        nativeUsdPrice: 3200,
      },
    });

    const sub1 = evaluateScannedAccount({
      account: {
        index: 1,
        derivationPath: "m/44'/60'/0'/0/1",
        address: ADDR_1,
        tokenBalanceRaw: 100n * pow10BigInt(6),
        nativeBalanceRaw: 0n,
      },
      assetMode: 'erc20',
      tokenDecimals: 6,
      gasFunderMode: 'index0',
      fees,
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 1,
        nativeUsdPrice: 3200,
      },
    });

    const sub2 = evaluateScannedAccount({
      account: {
        index: 2,
        derivationPath: "m/44'/60'/0'/0/2",
        address: ADDR_2,
        tokenBalanceRaw: 100n * pow10BigInt(6),
        nativeBalanceRaw: 0n,
      },
      assetMode: 'erc20',
      tokenDecimals: 6,
      gasFunderMode: 'index0',
      fees,
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 1,
        nativeUsdPrice: 3200,
      },
    });

    const underfunded = evaluatePreflightFunderCheck({
      funderAddress: ADDR_0,
      funderBalanceWei: 100_000_000_000_000n,
      selectedAccounts: [index0Erc20, sub1, sub2],
      assetMode: 'erc20',
      gasFunderMode: 'index0',
      fees,
      maxGwei: 10,
    });

    const expectedNativeTxFee = computeMaxTxFeeWei(21_000n, 5_000_000_000n, 15_000_000_000_000n);
    const expectedIndex0BufferedFee = computeBufferedFeeWei(
      computeMaxTxFeeWei(65_000n, 5_000_000_000n, 15_000_000_000_000n),
      DEFAULT_TOPUP_BUFFER_BPS,
    );

    expect(underfunded.topUpTxCount).toBe(2); // Index 0 is NOT self-funded
    expect(underfunded.funderOwnGasFeesWei).toBe(2n * expectedNativeTxFee + expectedIndex0BufferedFee);
    expect(underfunded.isFunderSufficient).toBe(false);
    expect(underfunded.canExecute).toBe(false);
    expect(underfunded.shortfallWei).toBe(
      underfunded.totalFunderRequiredWei - 100_000_000_000_000n,
    );

    // Sufficient balance + within MAX_GWEI cap -> allowed
    const sufficientlyFunded = evaluatePreflightFunderCheck({
      funderAddress: ADDR_0,
      funderBalanceWei: underfunded.totalFunderRequiredWei,
      selectedAccounts: [index0Erc20, sub1, sub2],
      assetMode: 'erc20',
      gasFunderMode: 'index0',
      fees,
      maxGwei: 10,
    });
    expect(sufficientlyFunded.isFunderSufficient).toBe(true);
    expect(sufficientlyFunded.isGasPriceWithinCap).toBe(true);
    expect(sufficientlyFunded.canExecute).toBe(true);

    // Sufficient balance BUT live gas (5 Gwei) exceeds MAX_GWEI cap (3 Gwei) -> blocked!
    const gasCapExceeded = evaluatePreflightFunderCheck({
      funderAddress: ADDR_0,
      funderBalanceWei: underfunded.totalFunderRequiredWei * 10n,
      selectedAccounts: [index0Erc20, sub1, sub2],
      assetMode: 'erc20',
      gasFunderMode: 'index0',
      fees,
      maxGwei: 3,
    });
    expect(gasCapExceeded.isFunderSufficient).toBe(true);
    expect(gasCapExceeded.isGasPriceWithinCap).toBe(false);
    expect(gasCapExceeded.canExecute).toBe(false);
  });

  it('Guardrail 1 (Zero-USD Price Guard): Testnet/Custom native sweeps with $0 USD price compute exact unitless Wei ratio without NaN or false dust blocks', () => {
    // 0.1 tBNB / Base Sepolia ETH with 1 Gwei gas -> fee = 0.000021 ETH (~0.021% of sweepable)
    const validTestnetNative = evaluateScannedAccount({
      account: {
        index: 1,
        derivationPath: "m/44'/60'/0'/0/1",
        address: ADDR_1,
        tokenBalanceRaw: 0n,
        nativeBalanceRaw: 100_000_000_000_000_000n, // 0.1 ETH
      },
      assetMode: 'native',
      tokenDecimals: 18,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n,
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 0,
        nativeUsdPrice: 0,
      },
    });

    expect(validTestnetNative.estimatedUsdMicros).toBe(0n);
    expect(validTestnetNative.estimatedGasUsdMicros).toBe(0n);
    expect(validTestnetNative.gasToBalanceBps).toBe(2n); // ~0.02% in bps (unitless Wei ratio)
    expect(validTestnetNative.dustReason).toBe('ok');
    expect(validTestnetNative.isEligibleByDefault).toBe(true);
    expect(validTestnetNative.canSelect).toBe(true);

    // High gas ratio on native sweep even with $0 USD price (fee = 21,000 Gwei, balance = 100,000 Gwei -> sweepable = 79,000 Gwei, ratio ~26.58% > 5%)
    const highRatioTestnetNative = evaluateScannedAccount({
      account: {
        index: 2,
        derivationPath: "m/44'/60'/0'/0/2",
        address: ADDR_2,
        tokenBalanceRaw: 0n,
        nativeBalanceRaw: 100_000_000_000_000n,
      },
      assetMode: 'native',
      tokenDecimals: 18,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n,
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 0,
        nativeUsdPrice: 0,
      },
    });

    expect(highRatioTestnetNative.gasToBalanceBps).toBeGreaterThan(500n);
    expect(highRatioTestnetNative.dustReason).toBe('gas_ratio_exceeded');
    expect(highRatioTestnetNative.isEligibleByDefault).toBe(false);
    expect(highRatioTestnetNative.canSelect).toBe(true);
  });

  it('Guardrail 1 (Zero-USD Price Guard): Unpriced Testnet/Custom ERC-20 sweeps skip USD dust/ratio blocks cleanly', () => {
    const unpricedErc20 = evaluateScannedAccount({
      account: {
        index: 1,
        derivationPath: "m/44'/60'/0'/0/1",
        address: ADDR_1,
        tokenBalanceRaw: 42n * pow10BigInt(18),
        nativeBalanceRaw: 0n,
      },
      assetMode: 'erc20',
      tokenDecimals: 18,
      gasFunderMode: 'index0',
      fees: {
        maxFeePerGasWei: 1_000_000_000n,
        erc20GasLimit: 65_000n,
        nativeGasLimit: 21_000n,
        l1DataFeeBufferWei: 0n,
      },
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 0,
        nativeUsdPrice: 0,
      },
    });

    expect(unpricedErc20.estimatedUsdMicros).toBe(0n);
    expect(unpricedErc20.estimatedGasUsdMicros).toBe(0n);
    expect(unpricedErc20.gasToBalanceBps).toBe(0n);
    expect(unpricedErc20.dustReason).toBe('ok');
    expect(unpricedErc20.isEligibleByDefault).toBe(true);
    expect(unpricedErc20.canSelect).toBe(true);
  });

  it('F-10: Excludes colliding customKey funderAddress from native sweeps and blocks execution when treasury equals funder', () => {
    const fees = {
      maxFeePerGasWei: 1_000_000_000n,
      erc20GasLimit: 65_000n,
      nativeGasLimit: 21_000n,
      l1DataFeeBufferWei: 0n,
    };

    // Custom funder happens to be derived index 2 (ADDR_2) during a native sweep
    const collidingCustomFunder = evaluateScannedAccount({
      account: {
        index: 2,
        derivationPath: "m/44'/60'/0'/0/2",
        address: ADDR_2,
        tokenBalanceRaw: 0n,
        nativeBalanceRaw: 5n * pow10BigInt(17),
      },
      assetMode: 'native',
      tokenDecimals: 18,
      gasFunderMode: 'customKey',
      funderAddress: ADDR_2,
      fees,
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 600,
        nativeUsdPrice: 600,
      },
    });

    expect(collidingCustomFunder.isIndex0Funder).toBe(true);
    expect(collidingCustomFunder.isFunderProtected).toBe(true);
    expect(collidingCustomFunder.canSelect).toBe(false);
    expect(collidingCustomFunder.sweepableAmountRaw).toBe(0n);
    expect(collidingCustomFunder.dustReason).toBe('index0_funder_protected');

    // Preflight blocks execution when treasuryAddress equals funderAddress (case-insensitive)
    const normalSub = evaluateScannedAccount({
      account: {
        index: 1,
        derivationPath: "m/44'/60'/0'/0/1",
        address: ADDR_1,
        tokenBalanceRaw: 0n,
        nativeBalanceRaw: 5n * pow10BigInt(17),
      },
      assetMode: 'native',
      tokenDecimals: 18,
      gasFunderMode: 'customKey',
      funderAddress: ADDR_2,
      fees,
      dustPolicy: {
        minSweepUsd: 5,
        maxGwei: 10,
        maxGasRatioPercent: 5,
        tokenUsdPrice: 600,
        nativeUsdPrice: 600,
      },
    });

    const blockedPreflight = evaluatePreflightFunderCheck({
      funderAddress: ADDR_2,
      funderBalanceWei: pow10BigInt(18),
      selectedAccounts: [normalSub],
      assetMode: 'native',
      gasFunderMode: 'customKey',
      treasuryAddress: ADDR_2.toLowerCase(),
      fees,
      maxGwei: 10,
    });

    expect(blockedPreflight.isTreasurySameAsFunder).toBe(true);
    expect(blockedPreflight.canExecute).toBe(false);
  });
});

