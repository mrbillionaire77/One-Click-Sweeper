import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { formatUnits } from '@/lib/evm-utils';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { cn, formatCompactToken, truncateAddress } from '@/lib/utils';
import type { BatchCheckpoint, SweepItemStatus } from '@/schemas/sweeper.schema';
import { getAssetMode, type WizardFormState } from './types';

interface Step4ExecuteWipeProps {
  form: WizardFormState;
  checkpoint: BatchCheckpoint | null;
  isExecuting: boolean;
  isPaused: boolean;
  isWiped: boolean;
  secretCopiedInSession: boolean;
  workerError: { code: string; message: string } | null;
  onPause: () => void;
  onResume: () => void;
  onRetryFailed: () => void;
  onExportJson: () => void;
  onWipeMemory: (clearClipboard: boolean) => void;
  onStartNewSession: () => void;
}

export function Step4ExecuteWipe({
  form,
  checkpoint,
  isExecuting,
  isPaused,
  isWiped,
  secretCopiedInSession,
  workerError,
  onPause,
  onResume,
  onRetryFailed,
  onExportJson,
  onWipeMemory,
  onStartNewSession,
}: Step4ExecuteWipeProps) {
  const { t } = useI18n();
  const [clearClipboard, setClearClipboard] = useState(false);

  const items = checkpoint?.items ?? [];
  const totalCount = items.length;
  const doneCount = items.filter((i) => i.status === 'DONE').length;
  const failedCount = items.filter((i) => i.status === 'FAILED').length;
  const pendingCount = items.filter(
    (i) => i.status === 'PENDING_GAS' || i.status === 'GAS_SENT' || i.status === 'SWEEP_SENT',
  ).length;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const assetMode = getAssetMode(form.tokenPreset);
  const assetDecimals = assetMode === 'native' ? 18 : form.tokenDecimals;

  const statusMeta = (status: SweepItemStatus): { label: string; className: string } => {
    switch (status) {
      case 'PENDING_GAS':
        return { label: t.step4.statusPendingGas, className: 'text-[var(--muted-foreground)]' };
      case 'GAS_SENT':
        return { label: t.step4.statusGasSent, className: 'text-[var(--accent)]' };
      case 'SWEEP_SENT':
        return { label: t.step4.statusSweepSent, className: 'text-[var(--accent)]' };
      case 'DONE':
        return { label: t.step4.statusDone, className: 'text-[var(--success)]' };
      case 'SKIPPED':
        return { label: t.step4.statusSkipped, className: 'text-[var(--muted-foreground)]' };
      case 'FAILED':
        return { label: t.step4.statusFailed, className: 'text-[var(--destructive)]' };
    }
  };

  return (
    <section aria-labelledby="step4-heading" className="space-y-6">
      <div>
        <h1
          id="step4-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]"
        >
          {t.step4.title}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--muted-foreground)] max-w-2xl">
          {t.step4.subtitle}
        </p>
      </div>

      {workerError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--destructive)]/40 bg-[var(--destructive-subtle)] p-4 text-xs text-[var(--destructive)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="bidi-ltr font-mono">{workerError.message}</span>
        </div>
      )}

      {/* Progress & Action Bar */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--foreground)]">{t.step4.progressLabel}</span>
          <span className="bidi-ltr font-mono tabular-nums text-[var(--muted-foreground)]">
            {doneCount} / {totalCount} ({progressPct}%)
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
          <div
            className="h-full bg-[var(--accent)] transition-transform duration-200 origin-left rtl:origin-right"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {isExecuting ? (
            <Button size="sm" variant="secondary" onClick={onPause}>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.step4.pauseButton}</span>
            </Button>
          ) : (
            !isWiped &&
            (isPaused || pendingCount > 0) && (
              <Button size="sm" variant="primary" onClick={onResume}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.step4.resumeButton}</span>
              </Button>
            )
          )}

          {!isExecuting && !isWiped && failedCount > 0 && (
            <Button size="sm" variant="outline" onClick={onRetryFailed}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.step4.retryFailedButton}</span>
            </Button>
          )}

          {checkpoint && (
            <Button size="sm" variant="outline" onClick={onExportJson}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.step4.exportJsonButton}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Per-Address State Machine Ledger */}
      <div className="space-y-2.5">
        {items.map((item) => {
          const meta = statusMeta(item.status);
          const isActive =
            isExecuting &&
            (item.status === 'PENDING_GAS' ||
              item.status === 'GAS_SENT' ||
              item.status === 'SWEEP_SENT');

          return (
            <div
              key={item.index}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="bidi-ltr font-mono font-semibold text-[var(--foreground)]">
                    {truncateAddress(item.address, 10, 8)}
                  </div>
                  <div className="bidi-ltr font-mono text-[11px] text-[var(--muted-foreground)]">
                    {item.derivationPath}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="bidi-ltr font-mono font-semibold tabular-nums text-[var(--foreground)]">
                    {formatCompactToken(formatUnits(BigInt(item.amountRaw), assetDecimals), 5)}{' '}
                    {form.tokenSymbol}
                  </span>
                  <span className={cn('inline-flex items-center gap-1.5 font-semibold', meta.className)}>
                    {isActive && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {item.status === 'DONE' && (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {item.status === 'FAILED' && (
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{meta.label}</span>
                  </span>
                </div>
              </div>

              {(item.gasTxHash || item.sweepTxHash || item.lastError) && (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--muted-foreground)]">
                  {item.gasTxHash && (
                    <span className="inline-flex items-center gap-1.5">
                      <span>{t.step4.gasTxLabel}:</span>
                      <span className="bidi-ltr font-mono text-[var(--foreground)]">
                        {truncateAddress(item.gasTxHash, 8, 6)}
                      </span>
                      {form.explorerUrl && (
                        <a
                          href={`${form.explorerUrl}/tx/${item.gasTxHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[var(--accent)] hover:underline"
                        >
                          <span>{t.step4.explorerLink}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </span>
                  )}

                  {item.sweepTxHash && (
                    <span className="inline-flex items-center gap-1.5">
                      <span>{t.step4.sweepTxLabel}:</span>
                      <span className="bidi-ltr font-mono text-[var(--foreground)]">
                        {truncateAddress(item.sweepTxHash, 8, 6)}
                      </span>
                      {form.explorerUrl && (
                        <a
                          href={`${form.explorerUrl}/tx/${item.sweepTxHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[var(--accent)] hover:underline"
                        >
                          <span>{t.step4.explorerLink}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </span>
                  )}

                  {item.lastError && (
                    <span className="text-[var(--destructive)]">{item.lastError}</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* End-of-Session Memory Wipe & Worker Termination */}
      <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[var(--accent)] shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              {t.step4.wipeSectionTitle}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
              {t.step4.wipeSectionDesc}
            </p>
          </div>
        </div>

        {isWiped ? (
          <div className="space-y-3">
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-[var(--success)]/35 bg-[var(--success-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--success)]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.step4.wipedConfirmation}</span>
            </div>
            <Button variant="primary" onClick={onStartNewSession}>
              {t.step4.startNewSession}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {secretCopiedInSession && (
              <label className="flex min-h-[40px] items-center gap-2.5 text-xs text-[var(--foreground)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearClipboard}
                  onChange={(e) => setClearClipboard(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>{t.step4.clearClipboardCheckbox}</span>
              </label>
            )}

            <Button
              size="lg"
              variant="destructive"
              onClick={() => onWipeMemory(clearClipboard)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{t.step4.wipeButton}</span>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
