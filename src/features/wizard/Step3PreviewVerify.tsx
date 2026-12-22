import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FlaskConical,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { formatUnits, getAddress } from '@/lib/evm-utils';
import { Button } from '@/components/ui/button';
import {
  sumBigInt,
  type EvaluatedAccount,
  type PreflightFunderCheck,
} from '@/crypto/sweep-math';
import { useI18n } from '@/i18n';
import {
  chunkHexAddress,
  cn,
  formatCompactToken,
  formatUsdFromMicros,
  truncateAddress,
} from '@/lib/utils';
import { getAssetMode, type WizardFormState } from './types';

interface Step3PreviewVerifyProps {
  form: WizardFormState;
  verifiedChainId: number | null;
  selectedAccounts: EvaluatedAccount[];
  preflight: PreflightFunderCheck;
  isCheckingFunder: boolean;
  onRefreshFunder: () => void;
  onCopyTreasury: () => void;
  onBack: () => void;
  onExecute: () => void;
}

export function Step3PreviewVerify({
  form,
  verifiedChainId,
  selectedAccounts,
  preflight,
  isCheckingFunder,
  onRefreshFunder,
  onCopyTreasury,
  onBack,
  onExecute,
}: Step3PreviewVerifyProps) {
  const { t, dir } = useI18n();
  const [confirmed, setConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  const assetMode = getAssetMode(form.tokenPreset);
  const assetDecimals = assetMode === 'native' ? 18 : form.tokenDecimals;

  const checksummedTreasury = (() => {
    try {
      return getAddress(form.treasuryAddress);
    } catch {
      return form.treasuryAddress;
    }
  })();

  const totalSweepableRaw = sumBigInt(selectedAccounts.map((a) => a.sweepableAmountRaw));
  const totalUsdMicros = sumBigInt(selectedAccounts.map((a) => a.estimatedUsdMicros));
  const alreadyGasReadyCount = selectedAccounts.filter((a) => a.hasSufficientGas).length;
  const needsTopUpCount = selectedAccounts.filter((a) => a.gasDeficitWei > 0n).length;

  const handleCopy = () => {
    void navigator.clipboard?.writeText(checksummedTreasury);
    onCopyTreasury();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const canProceed = preflight.canExecute && confirmed && !isCheckingFunder;

  return (
    <section aria-labelledby="step3-heading" className="space-y-6">
      <div>
        <h1
          id="step3-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]"
        >
          {t.step3.title}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--muted-foreground)] max-w-2xl">
          {t.step3.subtitle}
        </p>
      </div>

      {form.networkEnv === 'testnet' && (
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-subtle)] px-4 py-3 text-xs font-medium text-[var(--warning)]">
          <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.step3.testnetBanner}</span>
        </div>
      )}

      {/* Destination Treasury Visual Audit Card */}
      <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            {t.step3.treasuryCardTitle}
          </h2>
          <Button size="sm" variant="outline" onClick={handleCopy}>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? t.step3.copied : t.step3.copyAddress}</span>
          </Button>
        </div>

        <div className="bidi-ltr flex flex-wrap gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3.5 font-mono text-sm sm:text-base font-semibold tracking-wide text-[var(--foreground)]">
          {chunkHexAddress(checksummedTreasury).map((chunk, idx) => (
            <span
              key={`${chunk}-${idx}`}
              className={idx === 0 ? 'text-[var(--accent)]' : idx % 2 === 1 ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}
            >
              {chunk}
            </span>
          ))}
        </div>
        <p className="text-xs text-[var(--muted-foreground)]">{t.step3.treasuryCheckHint}</p>
        <div className="flex items-start gap-2 rounded-lg border border-[var(--warning)]/35 bg-[var(--warning-subtle)] px-3 py-2.5 text-xs leading-relaxed text-[var(--warning)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{t.step3.cexDepositWarning}</p>
        </div>
      </div>

      {/* Sweep Manifest Summary */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">
          {t.step3.networkSummaryTitle}
        </h2>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <dt className="text-[var(--muted-foreground)]">{t.step3.chainIdVerified}</dt>
            <dd className="mt-1 font-semibold text-[var(--foreground)]">
              {form.networkName}{' '}
              <span className="bidi-ltr font-mono text-[var(--success)]">
                (chainId {verifiedChainId ?? form.chainId})
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t.step3.selectedAddressesLabel}</dt>
            <dd className="bidi-ltr mt-1 font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              {selectedAccounts.length}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t.step3.totalToSweepLabel}</dt>
            <dd className="bidi-ltr mt-1 font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              {formatCompactToken(formatUnits(totalSweepableRaw, assetDecimals), 6)}{' '}
              {form.tokenSymbol}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t.step3.estUsdValueLabel}</dt>
            <dd className="bidi-ltr mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
              {formatUsdFromMicros(totalUsdMicros)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t.step3.alreadyGasReadyLabel}</dt>
            <dd className="bidi-ltr mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--success)]">
              {alreadyGasReadyCount}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t.step3.needsGasTopUpLabel}</dt>
            <dd className="bidi-ltr mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
              {needsTopUpCount}
            </dd>
          </div>
        </dl>
      </div>

      {/* Safeguard 3: Pre-Flight Gas Funder Balance Check Gate */}
      <div
        className={cn(
          'rounded-xl border p-5 space-y-4',
          preflight.isFunderSufficient &&
            preflight.isGasPriceWithinCap &&
            !preflight.isTreasurySameAsFunder
            ? 'border-[var(--success)]/40 bg-[var(--surface)]'
            : 'border-[var(--destructive)]/50 bg-[var(--destructive-subtle)]/40',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {preflight.isFunderSufficient && !preflight.isTreasurySameAsFunder ? (
              <ShieldCheck className="h-4 w-4 text-[var(--success)] shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-[var(--destructive)] shrink-0" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              {t.step3.funderCheckTitle}
            </h2>
          </div>

          <Button size="sm" variant="outline" disabled={isCheckingFunder} onClick={onRefreshFunder}>
            {isCheckingFunder ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isCheckingFunder ? t.step3.checkingFunder : t.step3.refreshFunderButton}</span>
          </Button>
        </div>

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <dt className="text-[var(--muted-foreground)]">{t.step3.funderAddressLabel}</dt>
            <dd className="bidi-ltr font-mono font-medium text-[var(--foreground)]">
              {truncateAddress(preflight.funderAddress, 8, 6)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <dt className="text-[var(--muted-foreground)]">{t.step3.funderBalanceLabel}</dt>
            <dd className="bidi-ltr font-mono font-bold tabular-nums text-[var(--foreground)]">
              {formatCompactToken(formatUnits(preflight.funderBalanceWei, 18), 6)}{' '}
              {form.nativeSymbol}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <dt className="text-[var(--muted-foreground)]">{t.step3.totalGasTopUpsLabel}</dt>
            <dd className="bidi-ltr font-mono tabular-nums text-[var(--foreground)]">
              {formatCompactToken(formatUnits(preflight.totalGasTopUpsWei, 18), 6)}{' '}
              {form.nativeSymbol}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <dt className="text-[var(--muted-foreground)]">{t.step3.funderOwnFeesLabel}</dt>
            <dd className="bidi-ltr font-mono tabular-nums text-[var(--foreground)]">
              {formatCompactToken(formatUnits(preflight.funderOwnGasFeesWei, 18), 6)}{' '}
              {form.nativeSymbol}
            </dd>
          </div>
          <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-1">
            <dt className="font-semibold text-[var(--foreground)]">
              {t.step3.totalFunderRequiredLabel}
            </dt>
            <dd className="bidi-ltr font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              {formatCompactToken(formatUnits(preflight.totalFunderRequiredWei, 18), 6)}{' '}
              {form.nativeSymbol}
            </dd>
          </div>
        </dl>

        {preflight.isTreasurySameAsFunder && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive-subtle)] p-3 text-xs font-semibold text-[var(--destructive)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.step3.treasurySameAsFunderBlocked}</span>
          </div>
        )}

        {preflight.isFunderSufficient ? (
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.step3.funderSufficient}</span>
          </div>
        ) : (
          <div
            role="alert"
            className="space-y-1 rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive-subtle)] p-3 text-xs text-[var(--destructive)]"
          >
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.step3.funderInsufficientTitle}</span>
            </p>
            <p>
              {t.step3.funderShortfallLabel}:{' '}
              <span className="bidi-ltr font-mono font-bold tabular-nums">
                {formatCompactToken(formatUnits(preflight.shortfallWei, 18), 6)} {form.nativeSymbol}
              </span>
            </p>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs">
          {preflight.isGasPriceWithinCap ? (
            <span className="text-[var(--success)] font-medium">
              {t.step3.gasCapStatusOk} (
              <span className="bidi-ltr font-mono tabular-nums">
                {formatCompactToken(formatUnits(preflight.currentMaxFeePerGasWei, 9), 3)} /{' '}
                {form.maxGwei} Gwei
              </span>
              )
            </span>
          ) : (
            <span className="text-[var(--destructive)] font-semibold">
              {t.step3.gasCapStatusBlocked} (
              <span className="bidi-ltr font-mono tabular-nums">
                {formatCompactToken(formatUnits(preflight.currentMaxFeePerGasWei, 9), 3)} &gt;{' '}
                {form.maxGwei} Gwei
              </span>
              )
            </span>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Checkbox */}
      <label className="flex min-h-[44px] items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--foreground)] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 h-5 w-5 accent-[var(--accent)] shrink-0"
        />
        <span>{t.step3.confirmCheckbox}</span>
      </label>

      {/* Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-6">
        <Button variant="outline" onClick={onBack}>
          {dir === 'rtl' ? (
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{t.steps.back}</span>
        </Button>

        <Button size="lg" variant="primary" disabled={!canProceed} onClick={onExecute}>
          <span>{t.step3.executeCta}</span>
        </Button>
      </div>
    </section>
  );
}
