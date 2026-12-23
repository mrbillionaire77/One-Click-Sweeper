import { AlertTriangle, ArrowLeft, ArrowRight } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAddress } from '@/lib/evm-utils';
import { AppFooter } from '@/components/AppFooter';
import { AppHeader } from '@/components/AppHeader';
import { LanguageSwitchOverlay } from '@/components/LanguageSwitchOverlay';
import { PWAUpdateBanner } from '@/components/PWAUpdateBanner';
import { Button } from '@/components/ui/button';
import {
  MULTICALL3_ADDRESS,
  NETWORK_PRESETS,
  type NetworkEnvironment,
} from '@/crypto/networks';
import {
  evaluatePreflightFunderCheck,
  evaluateScannedAccount,
  type RawScannedAccount,
} from '@/crypto/sweep-math';
import { useSweeperWorker } from '@/crypto/useSweeperWorker';
import type { ExecuteItemInput, ExecuteItemUpdateData } from '@/crypto/worker-types';
import { Step1Setup } from '@/features/wizard/Step1Setup';
import { Step2ScanSelect } from '@/features/wizard/Step2ScanSelect';
import { Step3PreviewVerify } from '@/features/wizard/Step3PreviewVerify';
import { Step4ExecuteWipe } from '@/features/wizard/Step4ExecuteWipe';
import { DesktopStepRail, MobileStepBar } from '@/features/wizard/StepRail';
import {
  applyNetworkEnvironment,
  doesFormMatchCheckpoint,
  getAssetMode,
  INITIAL_WIZARD_STATE,
  type WizardFormState,
  type WizardStep,
} from '@/features/wizard/types';
import {
  isDocsAppRoute,
  isXpubAppRoute,
  routeToHash,
  useHashRoute,
  type AppRoute,
} from '@/features/docs/router';
import { I18nProvider, useI18n } from '@/i18n';
import {
  clearSavedBatchCheckpoint,
  downloadBatchCheckpointJson,
  loadSavedBatchCheckpoint,
  saveBatchCheckpoint,
} from '@/lib/batch-storage';
import { generateBatchId } from '@/lib/utils';
import {
  sweepSetupSchema,
  type BatchCheckpoint,
  type BatchCheckpointItem,
} from '@/schemas/sweeper.schema';

const DocsShell = lazy(() => import('@/features/docs/DocsShell'));
const XpubShell = lazy(() => import('@/features/xpub/XpubShell'));

const THEME_STORAGE_KEY = 'one-click-sweeper:theme';

function resolveInitialTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function DocsLoadingFallback() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-20">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
    </div>
  );
}

function WizardWorkspace({
  onBusyChange,
  onGuardChange,
  onNavigate,
}: {
  onBusyChange: (busy: boolean) => void;
  onGuardChange: (shouldBlock: () => boolean, wipeBeforeLeave: () => void) => void;
  onNavigate: (route: AppRoute) => void;
}) {
  const { t, dir } = useI18n();
  const [step, setStep] = useState<WizardStep>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<WizardStep>(1);
  const [form, setForm] = useState<WizardFormState>(INITIAL_WIZARD_STATE);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Scan state
  const [rawAccounts, setRawAccounts] = useState<RawScannedAccount[]>([]);
  const [verifiedChainId, setVerifiedChainId] = useState<number | null>(null);
  const [usedMulticall3, setUsedMulticall3] = useState(true);
  const [nativePriceSource, setNativePriceSource] = useState<'chainlink' | 'fallback'>('fallback');
  const [funderAddress, setFunderAddress] = useState<`0x${string}`>(
    '0x0000000000000000000000000000000000000000',
  );
  const [funderBalanceWei, setFunderBalanceWei] = useState<bigint>(0n);
  const [liveMaxFeePerGasWei, setLiveMaxFeePerGasWei] = useState<bigint>(1_000_000_000n);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());

  // Checkpoint & execution state (public metadata only — zero secrets)
  const [savedCheckpoint, setSavedCheckpoint] = useState<BatchCheckpoint | null>(() =>
    loadSavedBatchCheckpoint(),
  );
  const [attachedCheckpoint, setAttachedCheckpoint] = useState<BatchCheckpoint | null>(null);
  const [activeCheckpoint, setActiveCheckpoint] = useState<BatchCheckpoint | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isWiped, setIsWiped] = useState(false);
  const [secretCopiedInSession, setSecretCopiedInSession] = useState(false);

  const {
    isScanning,
    isCheckingFunder,
    isExecuting,
    scanProgress,
    workerError,
    hasLoadedSecrets,
    hasLoadedCustomFunderKey,
    clearError,
    runScan,
    runCheckFunder,
    runExecute,
    pauseExecution,
    cancelOperation,
    wipeMemory,
  } = useSweeperWorker();

  const assetMode = getAssetMode(form.tokenPreset);

  const feeParameters = useMemo(
    () => ({
      maxFeePerGasWei: liveMaxFeePerGasWei,
      erc20GasLimit: form.erc20GasLimit,
      nativeGasLimit: form.nativeGasLimit,
      l1DataFeeBufferWei: form.l1DataFeeBufferWei,
    }),
    [liveMaxFeePerGasWei, form.erc20GasLimit, form.nativeGasLimit, form.l1DataFeeBufferWei],
  );

  const evaluatedAccounts = useMemo(() => {
    return rawAccounts.map((account) =>
      evaluateScannedAccount({
        account,
        assetMode,
        tokenDecimals: form.tokenDecimals,
        gasFunderMode: form.gasFunderMode,
        funderAddress,
        fees: feeParameters,
        dustPolicy: {
          minSweepUsd: form.minSweepUsd,
          maxGwei: form.maxGwei,
          maxGasRatioPercent: form.maxGasRatioPercent,
          tokenUsdPrice: form.tokenUsdPrice,
          nativeUsdPrice: form.nativeUsdPrice,
        },
      }),
    );
  }, [
    rawAccounts,
    assetMode,
    form.tokenDecimals,
    form.gasFunderMode,
    funderAddress,
    feeParameters,
    form.minSweepUsd,
    form.maxGwei,
    form.maxGasRatioPercent,
    form.tokenUsdPrice,
    form.nativeUsdPrice,
  ]);

  const selectedAccounts = useMemo(
    () => evaluatedAccounts.filter((acc) => selectedIndices.has(acc.index) && acc.canSelect),
    [evaluatedAccounts, selectedIndices],
  );

  const preflight = useMemo(
    () =>
      evaluatePreflightFunderCheck({
        funderAddress,
        funderBalanceWei,
        selectedAccounts,
        assetMode,
        gasFunderMode: form.gasFunderMode,
        treasuryAddress: form.treasuryAddress,
        fees: feeParameters,
        maxGwei: form.maxGwei,
      }),
    [
      funderAddress,
      funderBalanceWei,
      selectedAccounts,
      assetMode,
      form.gasFunderMode,
      form.treasuryAddress,
      feeParameters,
      form.maxGwei,
    ],
  );

  useEffect(() => {
    onBusyChange(isScanning || isExecuting || hasLoadedSecrets);
  }, [isScanning, isExecuting, hasLoadedSecrets, onBusyChange]);

  // Browser tab close / reload guard whenever secrets or active scanning/sweeping exist
  useEffect(() => {
    const shouldWarn =
      hasLoadedSecrets ||
      isScanning ||
      isExecuting ||
      form.mnemonic.trim().length > 0 ||
      form.gasFunderPrivateKey.trim().length > 0;
    if (!shouldWarn) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasLoadedSecrets, isExecuting, isScanning, form.mnemonic, form.gasFunderPrivateKey]);

  const handleFullWipe = useCallback(
    (clearClipboard: boolean) => {
      if (clearClipboard && typeof navigator !== 'undefined' && navigator.clipboard) {
        void navigator.clipboard.writeText('').catch(() => {});
      }
      wipeMemory();
      setForm((prev) => ({
        ...prev,
        mnemonic: '',
        gasFunderPrivateKey: '',
      }));
      setRawAccounts([]);
      setSelectedIndices(new Set());
      setVerifiedChainId(null);
      setNativePriceSource('fallback');
      setMaxReachedStep(1);
      setIsWiped(true);
      setIsPaused(false);
    },
    [wipeMemory],
  );

  const handleClearWalletSession = useCallback(() => {
    wipeMemory();
    setForm((prev) => ({
      ...prev,
      mnemonic: '',
      gasFunderPrivateKey: '',
    }));
    setRawAccounts([]);
    setSelectedIndices(new Set());
    setVerifiedChainId(null);
    setNativePriceSource('fallback');
    setMaxReachedStep(1);
    setIsWiped(false);
    setIsPaused(false);
  }, [wipeMemory]);

  const handleEnvironmentChange = useCallback((env: NetworkEnvironment) => {
    setFieldErrors({});
    clearError();
    setRawAccounts([]);
    setSelectedIndices(new Set());
    setVerifiedChainId(null);
    setNativePriceSource('fallback');
    setMaxReachedStep(1);
    setAttachedCheckpoint((prevCp) => (prevCp && prevCp.networkEnv === env ? prevCp : null));
    setForm((prev) => applyNetworkEnvironment(prev, env));
  }, [clearError]);

  const formRef = useRef(form);
  formRef.current = form;

  // F-12: Invalidate stale scan state whenever network, RPC, asset, funder mode, or treasury changes
  const handleStep1FormUpdate = useCallback(
    (updater: WizardFormState | ((prev: WizardFormState) => WizardFormState)) => {
      const prev = formRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      formRef.current = next;
      setForm(next);
      if (
        next.networkPreset !== prev.networkPreset ||
        next.chainId !== prev.chainId ||
        next.rpcUrl !== prev.rpcUrl ||
        next.tokenPreset !== prev.tokenPreset ||
        next.tokenAddress !== prev.tokenAddress ||
        next.tokenDecimals !== prev.tokenDecimals ||
        next.startIndex !== prev.startIndex ||
        next.endIndex !== prev.endIndex ||
        next.gasFunderMode !== prev.gasFunderMode ||
        next.treasuryAddress !== prev.treasuryAddress
      ) {
        setRawAccounts([]);
        setSelectedIndices(new Set());
        setVerifiedChainId(null);
        setNativePriceSource('fallback');
        setMaxReachedStep(1);
      }
    },
    [],
  );

  // Register hash-route navigation guard (wipes worker memory & volatile state before leaving)
  useEffect(() => {
    onGuardChange(
      () => isExecuting || isScanning || (hasLoadedSecrets && !isWiped),
      () => handleFullWipe(false),
    );
  }, [isExecuting, isScanning, hasLoadedSecrets, isWiped, handleFullWipe, onGuardChange]);

  // Clear wizard leave guard & busy indicator cleanly on route unmount
  useEffect(() => {
    return () => {
      onBusyChange(false);
      onGuardChange(
        () => false,
        () => {},
      );
    };
  }, [onBusyChange, onGuardChange]);

  const navigateStep = (next: WizardStep) => {
    setStep(next);
    setMaxReachedStep((prev) => (next > prev ? next : prev));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartScan = async () => {
    clearError();
    const canReuseLoadedSession =
      hasLoadedSecrets && !isWiped && form.mnemonic.trim().length === 0;

    const parsed = sweepSetupSchema.safeParse({
      networkEnv: form.networkEnv,
      networkPreset: form.networkPreset,
      rpcUrl: form.rpcUrl,
      chainId: form.chainId,
      networkName: form.networkName,
      nativeSymbol: form.nativeSymbol,
      explorerUrl: form.explorerUrl,
      useMulticall3: form.useMulticall3,
      l1DataFeeBufferWei: form.l1DataFeeBufferWei,
      tokenPreset: form.tokenPreset,
      tokenAddress: form.tokenAddress,
      tokenSymbol: form.tokenSymbol,
      tokenDecimals: form.tokenDecimals,
      tokenUsdPrice: form.tokenUsdPrice,
      nativeUsdPrice: form.nativeUsdPrice,
      reuseLoadedSession: canReuseLoadedSession,
      hasLoadedCustomFunderKey,
      mnemonic: form.mnemonic,
      startIndex: form.startIndex,
      endIndex: form.endIndex,
      gasFunderMode: form.gasFunderMode,
      gasFunderPrivateKey: form.gasFunderPrivateKey,
      treasuryAddress: form.treasuryAddress,
      minSweepUsd: form.minSweepUsd,
      maxGwei: form.maxGwei,
      maxGasRatioPercent: form.maxGasRatioPercent,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsWiped(false);
    navigateStep(2);

    const preset =
      form.networkPreset !== 'custom' ? NETWORK_PRESETS[form.networkPreset] : null;
    const chainlinkFeed = preset?.chainlinkNativeUsdFeed
      ? {
          address: preset.chainlinkNativeUsdFeed.address,
          decimals: preset.chainlinkNativeUsdFeed.decimals,
        }
      : undefined;

    const res = await runScan({
      rpcUrl: parsed.data.rpcUrl,
      chainId: parsed.data.chainId,
      networkName: parsed.data.networkName,
      nativeSymbol: parsed.data.nativeSymbol,
      useMulticall3: parsed.data.useMulticall3,
      multicall3Address: MULTICALL3_ADDRESS,
      l1DataFeeBufferWei: form.l1DataFeeBufferWei.toString(),
      erc20GasLimit: form.erc20GasLimit.toString(),
      nativeGasLimit: form.nativeGasLimit.toString(),
      chainlinkNativeUsdFeed: chainlinkFeed,
      assetMode,
      tokenAddress:
        assetMode === 'erc20' && parsed.data.tokenAddress
          ? getAddress(parsed.data.tokenAddress)
          : undefined,
      tokenDecimals: parsed.data.tokenDecimals,
      readTokenMetadata: form.tokenPreset === 'custom_erc20',
      reuseLoadedSession: canReuseLoadedSession,
      mnemonic: canReuseLoadedSession ? undefined : parsed.data.mnemonic,
      startIndex: parsed.data.startIndex,
      endIndex: parsed.data.endIndex,
      gasFunderMode: parsed.data.gasFunderMode,
      gasFunderPrivateKey: parsed.data.gasFunderPrivateKey,
    });

    if (!res) {
      // Return to Step 1 so user immediately sees RPC / chainId error banner
      setStep(1);
      return;
    }

    const effectiveNativeUsdPrice =
      res.liveNativeUsdPrice !== undefined ? res.liveNativeUsdPrice : form.nativeUsdPrice;
    const effectiveTokenUsdPrice =
      assetMode === 'native' ? effectiveNativeUsdPrice : form.tokenUsdPrice;
    const effectiveTokenDecimals =
      form.tokenPreset === 'custom_erc20' && res.detectedTokenDecimals !== undefined
        ? res.detectedTokenDecimals
        : form.tokenDecimals;
    const effectiveTokenSymbol =
      form.tokenPreset === 'custom_erc20' && res.detectedTokenSymbol
        ? res.detectedTokenSymbol
        : form.tokenSymbol;

    const gasWei = BigInt(res.maxFeePerGasWei);
    const liveL1Wei = BigInt(res.l1DataFeeBufferWei);

    // Clear raw mnemonic & funder private key from React form state now that worker holds volatile buffers
    setForm((prev) => ({
      ...prev,
      mnemonic: '',
      gasFunderPrivateKey: '',
      l1DataFeeBufferWei: liveL1Wei,
      nativeUsdPrice: effectiveNativeUsdPrice,
      tokenUsdPrice: effectiveTokenUsdPrice,
      tokenDecimals: effectiveTokenDecimals,
      tokenSymbol: effectiveTokenSymbol,
    }));

    const parsedRaw: RawScannedAccount[] = res.accounts.map((a) => ({
      index: a.index,
      derivationPath: a.derivationPath,
      address: a.address,
      tokenBalanceRaw: BigInt(a.tokenBalanceRaw),
      nativeBalanceRaw: BigInt(a.nativeBalanceRaw),
    }));

    setVerifiedChainId(res.verifiedChainId);
    setUsedMulticall3(res.usedMulticall3);
    setNativePriceSource(res.nativeUsdPriceSource);
    setFunderAddress(res.funderAddress);
    setFunderBalanceWei(BigInt(res.funderBalanceWei));
    setLiveMaxFeePerGasWei(gasWei);
    setRawAccounts(parsedRaw);

    // Pre-select all dust-eligible accounts using the freshly synced live prices & decimals
    const initialSelected = new Set<number>();
    for (const acc of parsedRaw) {
      const ev = evaluateScannedAccount({
        account: acc,
        assetMode,
        tokenDecimals: effectiveTokenDecimals,
        gasFunderMode: form.gasFunderMode,
        funderAddress: res.funderAddress,
        fees: {
          maxFeePerGasWei: gasWei,
          erc20GasLimit: form.erc20GasLimit,
          nativeGasLimit: form.nativeGasLimit,
          l1DataFeeBufferWei: liveL1Wei,
        },
        dustPolicy: {
          minSweepUsd: form.minSweepUsd,
          maxGwei: form.maxGwei,
          maxGasRatioPercent: form.maxGasRatioPercent,
          tokenUsdPrice: effectiveTokenUsdPrice,
          nativeUsdPrice: effectiveNativeUsdPrice,
        },
      });
      if (ev.isEligibleByDefault) {
        initialSelected.add(ev.index);
      }
    }
    setSelectedIndices(initialSelected);
  };

  const handleRefreshFunder = async () => {
    const res = await runCheckFunder({
      rpcUrl: form.rpcUrl,
      chainId: form.chainId,
      networkName: form.networkName,
      nativeSymbol: form.nativeSymbol,
      funderAddress,
      assetMode,
      l1DataFeeBufferWei: form.l1DataFeeBufferWei.toString(),
    });
    if (res) {
      setVerifiedChainId(res.verifiedChainId);
      setFunderBalanceWei(BigInt(res.funderBalanceWei));
      setLiveMaxFeePerGasWei(BigInt(res.maxFeePerGasWei));
      setForm((prev) => ({ ...prev, l1DataFeeBufferWei: BigInt(res.l1DataFeeBufferWei) }));
    }
  };

  const handleProceedToStep3 = async () => {
    navigateStep(3);
    await handleRefreshFunder();
  };

  const launchExecution = async (checkpointToRun: BatchCheckpoint, onlyRetryFailed = false) => {
    setIsPaused(false);
    const itemsForWorker: ExecuteItemInput[] = checkpointToRun.items.map((item) => {
      const resetFailed = onlyRetryFailed && item.status === 'FAILED';
      return {
        index: item.index,
        derivationPath: item.derivationPath,
        address: item.address as `0x${string}`,
        initialStatus: resetFailed
          ? item.sweepTxHash
            ? 'SWEEP_SENT'
            : item.gasTxHash
              ? 'GAS_SENT'
              : 'PENDING_GAS'
          : item.status,
        sweepableAmountRaw: item.amountRaw,
        gasDeficitWei: item.gasTopUpRaw,
        existingGasTxHash: item.gasTxHash as `0x${string}` | undefined,
        existingSweepTxHash: item.sweepTxHash as `0x${string}` | undefined,
      };
    });

    const result = await runExecute(
      {
        rpcUrl: form.rpcUrl,
        chainId: form.chainId,
        networkName: form.networkName,
        nativeSymbol: form.nativeSymbol,
        assetMode,
        tokenAddress:
          assetMode === 'erc20' && form.tokenAddress ? getAddress(form.tokenAddress) : undefined,
        tokenDecimals: form.tokenDecimals,
        treasuryAddress: getAddress(form.treasuryAddress),
        gasFunderMode: form.gasFunderMode,
        funderAddress,
        maxGweiCapWei: preflight.maxGweiCapWei.toString(),
        erc20GasLimit: form.erc20GasLimit.toString(),
        nativeGasLimit: form.nativeGasLimit.toString(),
        l1DataFeeBufferWei: form.l1DataFeeBufferWei.toString(),
        items: itemsForWorker,
      },
      (update: ExecuteItemUpdateData) => {
        setActiveCheckpoint((prev) => {
          if (!prev) return prev;
          const nextItems = prev.items.map((existing) =>
            existing.index === update.index
              ? {
                  ...existing,
                  status: update.status,
                  amountRaw: update.amountRaw,
                  gasTopUpRaw: update.gasTopUpRaw,
                  gasTxHash: update.gasTxHash ?? existing.gasTxHash,
                  sweepTxHash: update.sweepTxHash ?? existing.sweepTxHash,
                  lastError: update.lastError,
                  updatedAt: update.updatedAt,
                }
              : existing,
          );
          const nextCp: BatchCheckpoint = {
            ...prev,
            updatedAt: update.updatedAt,
            items: nextItems,
          };
          saveBatchCheckpoint(nextCp);
          setSavedCheckpoint(nextCp);
          return nextCp;
        });
      },
    );

    if (result?.paused) {
      setIsPaused(true);
    }
  };

  const handleStartExecution = async () => {
    const now = new Date().toISOString();
    const priorByIndex = new Map<number, BatchCheckpointItem>();
    const matchingCheckpoint =
      attachedCheckpoint && doesFormMatchCheckpoint(form, attachedCheckpoint)
        ? attachedCheckpoint
        : null;

    if (matchingCheckpoint) {
      for (const item of matchingCheckpoint.items) {
        priorByIndex.set(item.index, item);
      }
    }

    const items: BatchCheckpointItem[] = selectedAccounts.map((acc) => {
      const prior = priorByIndex.get(acc.index);
      if (prior && prior.address.toLowerCase() === acc.address.toLowerCase()) {
        return {
          ...prior,
          amountRaw: acc.sweepableAmountRaw.toString(),
          gasTopUpRaw: acc.gasDeficitWei.toString(),
          updatedAt: now,
        };
      }
      return {
        index: acc.index,
        derivationPath: acc.derivationPath,
        address: acc.address,
        // F-13: Never persist SWEEP_SENT before Phase B actually broadcasts and returns a sweepTxHash
        status: 'PENDING_GAS',
        amountRaw: acc.sweepableAmountRaw.toString(),
        gasTopUpRaw: acc.gasDeficitWei.toString(),
        updatedAt: now,
      };
    });

    const newCheckpoint: BatchCheckpoint = {
      schemaVersion: 1,
      batchId: matchingCheckpoint?.batchId ?? generateBatchId(),
      createdAt: matchingCheckpoint?.createdAt ?? now,
      updatedAt: now,
      networkEnv: form.networkEnv,
      chainId: form.chainId,
      networkName: form.networkName,
      assetMode,
      tokenSymbol: form.tokenSymbol,
      tokenDecimals: assetMode === 'native' ? 18 : form.tokenDecimals,
      tokenAddress:
        assetMode === 'erc20' && form.tokenAddress ? getAddress(form.tokenAddress) : undefined,
      treasuryAddress: getAddress(form.treasuryAddress),
      gasFunderMode: form.gasFunderMode,
      items,
    };

    saveBatchCheckpoint(newCheckpoint);
    setSavedCheckpoint(newCheckpoint);
    setActiveCheckpoint(newCheckpoint);
    navigateStep(4);
    await launchExecution(newCheckpoint, false);
  };

  return (
    <>
      <MobileStepBar currentStep={step} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
          <DesktopStepRail
            currentStep={step}
            maxReachedStep={maxReachedStep}
            form={form}
            isLocked={isScanning || isExecuting || isWiped}
            onSelectStep={(s) => setStep(s)}
          />

          <div className="min-w-0 flex-1 space-y-6">
            {step === 1 && (
              <Step1Setup
                form={form}
                fieldErrors={fieldErrors}
                workerError={workerError}
                isScanning={isScanning}
                hasLoadedSecrets={hasLoadedSecrets}
                hasLoadedCustomFunderKey={hasLoadedCustomFunderKey}
                isWiped={isWiped}
                savedCheckpoint={savedCheckpoint}
                attachedCheckpoint={attachedCheckpoint}
                onUpdateForm={handleStep1FormUpdate}
                onEnvironmentChange={handleEnvironmentChange}
                onAttachCheckpoint={setAttachedCheckpoint}
                onDismissSavedCheckpoint={() => {
                  clearSavedBatchCheckpoint();
                  setSavedCheckpoint(null);
                  setAttachedCheckpoint(null);
                }}
                onClearWalletSession={handleClearWalletSession}
                onSecretClipboardTouch={() => setSecretCopiedInSession(true)}
                onStartScan={() => void handleStartScan()}
              />
            )}

            {step === 2 && (
              <Step2ScanSelect
                form={form}
                isScanning={isScanning}
                scanProgress={scanProgress}
                verifiedChainId={verifiedChainId}
                usedMulticall3={usedMulticall3}
                liveMaxFeePerGasWei={liveMaxFeePerGasWei}
                nativePriceSource={nativePriceSource}
                evaluatedAccounts={evaluatedAccounts}
                selectedIndices={selectedIndices}
                onToggleIndex={(idx) =>
                  setSelectedIndices((prev) => {
                    const next = new Set(prev);
                    if (next.has(idx)) {
                      next.delete(idx);
                    } else {
                      next.add(idx);
                    }
                    return next;
                  })
                }
                onSelectAllEligible={() =>
                  setSelectedIndices(
                    new Set(evaluatedAccounts.filter((a) => a.isEligibleByDefault).map((a) => a.index)),
                  )
                }
                onDeselectAll={() => setSelectedIndices(new Set())}
                onUpdateDustParam={(patch, manualPriceEdit) => {
                  if (manualPriceEdit) {
                    setNativePriceSource('fallback');
                  }
                  setForm((prev) => ({ ...prev, ...patch }));
                }}
                onRescan={() => setStep(1)}
                onCancelScan={() => {
                  cancelOperation();
                  setStep(1);
                }}
                onBack={() => setStep(1)}
                onProceed={() => void handleProceedToStep3()}
              />
            )}

            {step === 3 && (
              <Step3PreviewVerify
                form={form}
                verifiedChainId={verifiedChainId}
                selectedAccounts={selectedAccounts}
                preflight={preflight}
                isCheckingFunder={isCheckingFunder}
                onRefreshFunder={() => void handleRefreshFunder()}
                onCopyTreasury={() => setSecretCopiedInSession(true)}
                onBack={() => setStep(2)}
                onExecute={() => void handleStartExecution()}
              />
            )}

            {step === 4 && (
              <Step4ExecuteWipe
                form={form}
                checkpoint={activeCheckpoint}
                isExecuting={isExecuting}
                isPaused={isPaused}
                isWiped={isWiped}
                secretCopiedInSession={secretCopiedInSession}
                workerError={workerError}
                onPause={pauseExecution}
                onResume={() => activeCheckpoint && void launchExecution(activeCheckpoint, false)}
                onRetryFailed={() => activeCheckpoint && void launchExecution(activeCheckpoint, true)}
                onExportJson={() => activeCheckpoint && downloadBatchCheckpointJson(activeCheckpoint)}
                onWipeMemory={handleFullWipe}
                onStartNewSession={() => {
                  setActiveCheckpoint(null);
                  setAttachedCheckpoint(null);
                  setIsWiped(false);
                  setSecretCopiedInSession(false);
                  setStep(1);
                  setMaxReachedStep(1);
                }}
              />
            )}

            {/* Subtle, understated Beginner Guide & Offline xpub Tool prompts */}
            <div className="space-y-3">
              <a
                href={routeToHash('/docs')}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate('/docs');
                }}
                className="group flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/60 px-4 py-3 text-xs sm:text-sm hover:border-[var(--border-strong)] hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <span className="text-[var(--muted-foreground)]">{t.guidePrompt.text}</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] group-hover:underline underline-offset-4">
                  <span>{t.guidePrompt.cta}</span>
                  {dir === 'rtl' ? (
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                </span>
              </a>

              <a
                href={routeToHash('/xpub')}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate('/xpub');
                }}
                className="group flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/60 px-4 py-3 text-xs sm:text-sm hover:border-[var(--border-strong)] hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <span className="text-[var(--muted-foreground)]">{t.xpubPrompt.text}</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] group-hover:underline underline-offset-4">
                  <span>{t.xpubPrompt.cta}</span>
                  {dir === 'rtl' ? (
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                </span>
              </a>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

function AppShell() {
  const { t } = useI18n();
  const { route, navigate, setNavigationGuard } = useHashRoute();
  const [theme, setTheme] = useState<'dark' | 'light'>(resolveInitialTheme);
  const [isSessionBusy, setIsSessionBusy] = useState(false);
  const [pendingLeaveTarget, setPendingLeaveTarget] = useState<{
    target: AppRoute;
    wipeFn: () => void;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove('theme-switching');
      });
    });
  }, []);

  const handleGuardChange = useCallback(
    (shouldBlock: () => boolean, wipeBeforeLeave: () => void) => {
      setNavigationGuard(shouldBlock, (target) => {
        setPendingLeaveTarget({
          target,
          wipeFn: () => {
            wipeBeforeLeave();
            setPendingLeaveTarget(null);
            navigate(target, { bypassGuard: true });
          },
        });
      });
    },
    [navigate, setNavigationGuard],
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--background)] text-[var(--foreground)]">
      <LanguageSwitchOverlay />
      <AppHeader
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onNavigate={(r) => navigate(r)}
      />

      {isDocsAppRoute(route) ? (
        <Suspense fallback={<DocsLoadingFallback />}>
          <DocsShell route={route} onNavigate={(r) => navigate(r)} />
        </Suspense>
      ) : isXpubAppRoute(route) ? (
        <Suspense fallback={<DocsLoadingFallback />}>
          <XpubShell
            onNavigate={(r) => navigate(r)}
            onBusyChange={setIsSessionBusy}
            onGuardChange={handleGuardChange}
          />
        </Suspense>
      ) : (
        <WizardWorkspace
          onBusyChange={setIsSessionBusy}
          onGuardChange={handleGuardChange}
          onNavigate={(r) => navigate(r)}
        />
      )}

      <AppFooter onNavigate={(r) => navigate(r)} />
      <PWAUpdateBanner suppressPrompt={isSessionBusy} />

      {/* Active Session Leave Guard Modal */}
      {pendingLeaveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-guard-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-[var(--warning)] shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <h2 id="leave-guard-title" className="text-base font-semibold text-[var(--foreground)]">
                  {t.guards.leaveTitle}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {t.guards.leaveDesc}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setPendingLeaveTarget(null)}>
                {t.guards.stayButton}
              </Button>
              <Button variant="destructive" onClick={() => pendingLeaveTarget.wipeFn()}>
                {t.guards.wipeAndLeaveButton}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppShell />
    </I18nProvider>
  );
}
