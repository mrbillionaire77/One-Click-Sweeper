import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Fuel,
  Loader2,
  RefreshCw,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import { formatUnits } from '@/lib/evm-utils';
import { Button } from '@/components/ui/button';
import { HelpTooltip } from '@/components/ui/HelpTooltip';
import { NumericInput } from '@/components/ui/NumericInput';
import { gweiNumberToWei, sumBigInt, type EvaluatedAccount } from '@/crypto/sweep-math';
import type { ScanProgressState } from '@/crypto/useSweeperWorker';
import { useI18n } from '@/i18n';
import {
  cn,
  formatBpsAsPercent,
  formatCompactToken,
  formatUsdFromMicros,
  truncateAddress,
} from '@/lib/utils';
import { getAssetMode, type WizardFormState } from './types';

function formatGasDelta(wei: bigint, symbol: string): string {
  if (wei < 1_000_000_000_000n) {
    return `<0.000001 ${symbol}`;
  }
  return `+${formatCompactToken(formatUnits(wei, 18), 6)} ${symbol}`;
}

interface Step2ScanSelectProps {
  form: WizardFormState;
  isScanning: boolean;
  scanProgress: ScanProgressState | null;
  verifiedChainId: number | null;
  usedMulticall3: boolean;
  liveMaxFeePerGasWei: bigint;
  nativePriceSource: 'chainlink' | 'fallback';
  evaluatedAccounts: EvaluatedAccount[];
  selectedIndices: Set<number>;
  onToggleIndex: (index: number) => void;
  onSelectAllEligible: () => void;
  onDeselectAll: () => void;
  onUpdateDustParam: (patch: Partial<WizardFormState>, manualPriceEdit?: boolean) => void;
  onRescan: () => void;
  onCancelScan: () => void;
  onBack: () => void;
  onProceed: () => void;
}

export function Step2ScanSelect({
  form,
  isScanning,
  scanProgress,
  verifiedChainId,
  usedMulticall3,
  liveMaxFeePerGasWei,
  nativePriceSource,
  evaluatedAccounts,
  selectedIndices,
  onToggleIndex,
  onSelectAllEligible,
  onDeselectAll,
  onUpdateDustParam,
  onRescan,
  onCancelScan,
  onBack,
  onProceed,
}: Step2ScanSelectProps) {
  const { t, dir } = useI18n();
  const assetMode = getAssetMode(form.tokenPreset);
  const assetDecimals = assetMode === 'native' ? 18 : form.tokenDecimals;

  const selectedAccounts = evaluatedAccounts.filter((a) => selectedIndices.has(a.index));
  const totalSelectedRaw = sumBigInt(selectedAccounts.map((a) => a.sweepableAmountRaw));
  const totalSelectedUsdMicros = sumBigInt(selectedAccounts.map((a) => a.estimatedUsdMicros));
  const totalGasTopUpsWei = sumBigInt(selectedAccounts.map((a) => a.gasDeficitWei));
  const gasReadyCount = selectedAccounts.filter((a) => a.hasSufficientGas).length;

  const gasPriceGweiStr = formatCompactToken(formatUnits(liveMaxFeePerGasWei, 9), 3);
  const exceedsGasCap = liveMaxFeePerGasWei > gweiNumberToWei(form.maxGwei);

  const stageLabel =
    scanProgress?.stage === 'verifying_chain'
      ? t.step2.scanProgressVerifying
      : scanProgress?.stage === 'scanning'
        ? t.step2.scanProgressScanning
        : t.step2.scanProgressDeriving;

  const getStatusDisplay = (acc: EvaluatedAccount): { text: string; tone: string } => {
    if (acc.dustReason === 'index0_funder_protected') {
      return { text: t.step2.statusIndex0Protected, tone: 'text-[var(--accent)]' };
    }
    if (acc.dustReason === 'insufficient_for_native_fee') {
      return { text: t.step2.statusInsufficientNativeFee, tone: 'text-[var(--warning)]' };
    }
    if (acc.dustReason === 'zero_balance') {
      return { text: t.step2.statusZero, tone: 'text-[var(--muted-foreground)]' };
    }
    if (acc.dustReason === 'below_min_usd') {
      return { text: t.step2.statusBelowMinUsd, tone: 'text-[var(--warning)]' };
    }
    if (acc.dustReason === 'gas_ratio_exceeded') {
      return {
        text: `${t.step2.statusGasRatioHigh} (${formatBpsAsPercent(acc.gasToBalanceBps)})`,
        tone: 'text-[var(--warning)]',
      };
    }
    if (acc.isIndex0Funder && assetMode === 'erc20') {
      return { text: t.step2.statusIndex0Erc20, tone: 'text-[var(--accent)]' };
    }
    if (assetMode === 'erc20' && acc.hasSufficientGas) {
      return { text: t.step2.statusGasReady, tone: 'text-[var(--success)]' };
    }
    if (assetMode === 'erc20' && acc.gasDeficitWei > 0n) {
      return { text: t.step2.statusNeedsGas, tone: 'text-[var(--foreground)]' };
    }
    return { text: t.step2.statusSweepable, tone: 'text-[var(--success)]' };
  };

  if (isScanning) {
    const pct =
      scanProgress && scanProgress.total > 0
        ? Math.min(100, Math.round((scanProgress.completed / scanProgress.total) * 100))
        : 0;
    return (
      <section className="space-y-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)] shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">{stageLabel}</h2>
            <p className="bidi-ltr mt-0.5 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {scanProgress?.completed ?? 0} / {scanProgress?.total ?? 0} ({pct}%)
            </p>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
          <div
            className="h-full bg-[var(--accent)] transition-transform duration-200 origin-left rtl:origin-right"
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>

        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={onCancelScan}>
            {t.step2.cancelScan}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="step2-heading" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1
            id="step2-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]"
          >
            {t.step2.title}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--muted-foreground)] max-w-2xl">
            {t.step2.subtitle}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onRescan}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.step2.rescanButton}</span>
        </Button>
      </div>

      {/* Unboxed Verified Metadata Strip */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[var(--border)] py-2.5 text-xs text-[var(--muted-foreground)]">
        <span className="inline-flex items-center gap-1.5 text-[var(--success)] font-medium">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {t.step2.chainVerifiedLabel}:{' '}
            <span className="bidi-ltr font-mono tabular-nums">{verifiedChainId ?? form.chainId}</span>
          </span>
        </span>
        <span aria-hidden="true">·</span>
        <span>{usedMulticall3 ? t.step2.multicallLabel : t.step2.fallbackScanLabel}</span>
        <span aria-hidden="true">·</span>
        <span>
          {t.step2.currentGasLabel}:{' '}
          <span
            className={cn(
              'bidi-ltr font-mono tabular-nums font-medium',
              exceedsGasCap ? 'text-[var(--destructive)]' : 'text-[var(--foreground)]',
            )}
          >
            {gasPriceGweiStr} Gwei
          </span>
        </span>
      </div>

      {exceedsGasCap && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--destructive)]/40 bg-[var(--destructive-subtle)] p-3.5 text-xs text-[var(--destructive)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{t.step2.gasCapExceededWarning}</p>
        </div>
      )}

      {/* Real-Time Dust & Fee Controls */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{t.step2.controlsHeading}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1">
              <label htmlFor="dust-min-usd" className="text-[var(--muted-foreground)] truncate">
                {t.step2.minSweepUsdLabel}
              </label>
              <HelpTooltip
                content={t.tooltips.minSweepUsd}
                label={t.step2.minSweepUsdLabel}
              />
            </div>
            <NumericInput
              id="dust-min-usd"
              min={0}
              max={1_000_000}
              fallbackValue={0}
              value={form.minSweepUsd}
              onCommit={(val) => onUpdateDustParam({ minSweepUsd: val })}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono tabular-nums text-[var(--foreground)]"
            />
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1">
              <label htmlFor="dust-max-gwei" className="text-[var(--muted-foreground)] truncate">
                {t.step2.maxGweiLabel}
              </label>
              <HelpTooltip content={t.tooltips.maxGwei} label={t.step2.maxGweiLabel} />
            </div>
            <NumericInput
              id="dust-max-gwei"
              min={0.0001}
              max={10_000}
              fallbackValue={1}
              value={form.maxGwei}
              onCommit={(val) => onUpdateDustParam({ maxGwei: val })}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono tabular-nums text-[var(--foreground)]"
            />
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1">
              <label htmlFor="dust-max-ratio" className="text-[var(--muted-foreground)] truncate">
                {t.step2.maxGasRatioLabel}
              </label>
              <HelpTooltip
                content={t.tooltips.maxGasRatio}
                label={t.step2.maxGasRatioLabel}
              />
            </div>
            <NumericInput
              id="dust-max-ratio"
              min={0.1}
              max={100}
              fallbackValue={5}
              value={form.maxGasRatioPercent}
              onCommit={(val) => onUpdateDustParam({ maxGasRatioPercent: val })}
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono tabular-nums text-[var(--foreground)]"
            />
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1 min-w-0">
                <label htmlFor="dust-native-price" className="text-[var(--muted-foreground)] truncate">
                  {t.step2.nativePriceLabel}
                </label>
                <HelpTooltip
                  content={t.tooltips.nativeUsdPrice}
                  label={t.step2.nativePriceLabel}
                  align="end"
                />
              </div>
              <span
                className={cn(
                  'shrink-0 font-mono text-[10px] font-medium',
                  nativePriceSource === 'chainlink'
                    ? 'text-[var(--success)]'
                    : 'text-[var(--muted-foreground)]',
                )}
              >
                {nativePriceSource === 'chainlink'
                  ? t.step2.priceSourceChainlink
                  : t.step2.priceSourceManual}
              </span>
            </div>
            <NumericInput
              id="dust-native-price"
              min={0}
              max={10_000_000}
              fallbackValue={0}
              value={form.nativeUsdPrice}
              onCommit={(val) =>
                onUpdateDustParam(
                  assetMode === 'native'
                    ? { nativeUsdPrice: val, tokenUsdPrice: val }
                    : { nativeUsdPrice: val },
                  true,
                )
              }
              className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono tabular-nums text-[var(--foreground)]"
            />
          </div>

          {assetMode === 'erc20' && (
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-1">
                <label htmlFor="dust-token-price" className="text-[var(--muted-foreground)] truncate">
                  {t.step2.tokenPriceLabel}
                </label>
                <HelpTooltip
                  content={t.tooltips.tokenUsdPrice}
                  label={t.step2.tokenPriceLabel}
                  align="end"
                />
              </div>
              <NumericInput
                id="dust-token-price"
                min={0}
                max={10_000_000}
                fallbackValue={0}
                value={form.tokenUsdPrice}
                onCommit={(val) => onUpdateDustParam({ tokenUsdPrice: val })}
                className="w-full min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono tabular-nums text-[var(--foreground)]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="text-xs text-[var(--muted-foreground)]">{t.step2.selectedCountLabel}</div>
          <div className="bidi-ltr mt-1 font-mono text-lg font-bold tabular-nums text-[var(--foreground)]">
            {selectedAccounts.length} / {evaluatedAccounts.length}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="text-xs text-[var(--muted-foreground)]">{t.step2.totalSelectedLabel}</div>
          <div className="bidi-ltr mt-1 font-mono text-lg font-bold tabular-nums text-[var(--foreground)] truncate">
            {formatCompactToken(formatUnits(totalSelectedRaw, assetDecimals), 4)} {form.tokenSymbol}
          </div>
          <div className="bidi-ltr font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {formatUsdFromMicros(totalSelectedUsdMicros)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="text-xs text-[var(--muted-foreground)]">{t.step2.estGasTopUpsLabel}</div>
          <div className="bidi-ltr mt-1 font-mono text-lg font-bold tabular-nums text-[var(--foreground)] truncate">
            {formatCompactToken(formatUnits(totalGasTopUpsWei, 18), 6)} {form.nativeSymbol}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <div className="text-xs text-[var(--muted-foreground)]">{t.step2.gasReadyCountLabel}</div>
          <div className="bidi-ltr mt-1 font-mono text-lg font-bold tabular-nums text-[var(--success)]">
            {gasReadyCount}
          </div>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onSelectAllEligible}>
          {t.step2.selectAllSweepable}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDeselectAll}>
          {t.step2.deselectAll}
        </Button>
      </div>

      {evaluatedAccounts.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--foreground)]">{t.step2.emptyStateTitle}</p>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t.step2.emptyStateDesc}</p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th className="px-3 py-3 text-start font-medium">{t.step2.colSelect}</th>
                  <th className="px-3 py-3 text-start font-medium">{t.step2.colAccount}</th>
                  <th className="px-3 py-3 text-end font-medium">{t.step2.colBalance}</th>
                  <th className="px-3 py-3 text-end font-medium">{t.step2.colNativeGas}</th>
                  <th className="px-3 py-3 text-end font-medium">{t.step2.colGasDelta}</th>
                  <th className="px-3 py-3 text-start font-medium">{t.step2.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {evaluatedAccounts.map((acc) => {
                  const checked = selectedIndices.has(acc.index);
                  const status = getStatusDisplay(acc);
                  return (
                    <tr
                      key={acc.index}
                      className={cn(
                        'transition-colors',
                        checked ? 'bg-[var(--accent-subtle)]/45' : 'hover:bg-[var(--surface-muted)]/60',
                        !acc.canSelect && 'opacity-65',
                      )}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select index ${acc.index}`}
                          checked={checked}
                          disabled={!acc.canSelect}
                          onChange={() => onToggleIndex(acc.index)}
                          className="h-4 w-4 accent-[var(--accent)] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="bidi-ltr font-mono font-medium text-[var(--foreground)]">
                          {truncateAddress(acc.address, 8, 6)}
                        </div>
                        <div className="bidi-ltr font-mono text-[11px] text-[var(--muted-foreground)]">
                          {acc.derivationPath}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <div className="bidi-ltr font-mono font-semibold tabular-nums text-[var(--foreground)]">
                          {formatCompactToken(formatUnits(acc.sweepableAmountRaw, assetDecimals), 5)}{' '}
                          {form.tokenSymbol}
                        </div>
                        <div className="bidi-ltr font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                          {formatUsdFromMicros(acc.estimatedUsdMicros)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <span className="bidi-ltr font-mono tabular-nums text-[var(--muted-foreground)]">
                          {formatCompactToken(formatUnits(acc.nativeBalanceRaw, 18), 5)}{' '}
                          {form.nativeSymbol}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <span className="bidi-ltr font-mono tabular-nums text-[var(--foreground)]">
                          {acc.gasDeficitWei > 0n
                            ? formatGasDelta(acc.gasDeficitWei, form.nativeSymbol)
                            : '0'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn('inline-flex items-center gap-1.5 font-medium', status.tone)}>
                          {acc.isFunderProtected ? (
                            <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : acc.gasDeficitWei > 0n ? (
                            <Fuel className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : null}
                          <span>{status.text}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View (>=44px touch targets) */}
          <div className="space-y-3 md:hidden">
            {evaluatedAccounts.map((acc) => {
              const checked = selectedIndices.has(acc.index);
              const status = getStatusDisplay(acc);
              return (
                <div
                  key={acc.index}
                  className={cn(
                    'rounded-xl border p-4 transition-colors',
                    checked
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)]/40'
                      : 'border-[var(--border)] bg-[var(--surface)]',
                    !acc.canSelect && 'opacity-70',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <label className="flex min-h-[44px] min-w-[160px] flex-1 items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!acc.canSelect}
                        onChange={() => onToggleIndex(acc.index)}
                        className="mt-1 h-5 w-5 accent-[var(--accent)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="bidi-ltr font-mono text-xs font-semibold text-[var(--foreground)] truncate">
                          {truncateAddress(acc.address, 8, 6)}
                        </div>
                        <div className="bidi-ltr font-mono text-[11px] text-[var(--muted-foreground)] truncate">
                          {acc.derivationPath}
                        </div>
                      </div>
                    </label>
                    <div className="max-w-full min-w-0 text-end">
                      <div className="bidi-ltr font-mono text-sm font-bold tabular-nums text-[var(--foreground)] truncate">
                        {formatCompactToken(formatUnits(acc.sweepableAmountRaw, assetDecimals), 4)}{' '}
                        {form.tokenSymbol}
                      </div>
                      <div className="bidi-ltr font-mono text-[11px] tabular-nums text-[var(--muted-foreground)] truncate">
                        {formatUsdFromMicros(acc.estimatedUsdMicros)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-xs">
                    <span className={cn('font-medium', status.tone)}>{status.text}</span>
                    <span className="bidi-ltr font-mono tabular-nums text-[var(--muted-foreground)]">
                      {acc.gasDeficitWei > 0n
                        ? formatGasDelta(acc.gasDeficitWei, form.nativeSymbol)
                        : `${formatCompactToken(formatUnits(acc.nativeBalanceRaw, 18), 5)} ${form.nativeSymbol}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Footer Nav */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-6">
        <Button variant="outline" onClick={onBack}>
          {dir === 'rtl' ? (
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{t.steps.back}</span>
        </Button>

        <Button
          size="lg"
          variant="primary"
          disabled={selectedAccounts.length === 0}
          onClick={onProceed}
        >
          <span>{t.step2.proceedPreview}</span>
          {dir === 'rtl' ? (
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      </div>
    </section>
  );
}
