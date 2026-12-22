import { Check, ShieldCheck } from 'lucide-react';
import { useI18n } from '@/i18n';
import { cn, truncateAddress } from '@/lib/utils';
import type { WizardFormState, WizardStep } from './types';

interface StepRailProps {
  currentStep: WizardStep;
  maxReachedStep: WizardStep;
  form: WizardFormState;
  isLocked: boolean;
  onSelectStep: (step: WizardStep) => void;
}

export function MobileStepBar({ currentStep }: { currentStep: WizardStep }) {
  const { t } = useI18n();
  const labels: Record<WizardStep, string> = {
    1: t.steps.step1Short,
    2: t.steps.step2Short,
    3: t.steps.step3Short,
    4: t.steps.step4Short,
  };
  const progressPercent = (currentStep / 4) * 100;

  return (
    <div className="sticky top-14 z-20 border-b border-[var(--border)] bg-[var(--background)]/95 backdrop-blur-sm lg:hidden">
      <div className="mx-auto flex h-10 max-w-6xl items-center justify-between gap-2 px-4 text-xs">
        <span className="flex min-w-0 items-center font-semibold text-[var(--foreground)]">
          <span className="bidi-ltr shrink-0 font-mono tabular-nums text-[var(--accent)]">
            0{currentStep} / 04
          </span>
          <span aria-hidden="true" className="mx-2 shrink-0 text-[var(--border-strong)]">
            ·
          </span>
          <span className="truncate">{labels[currentStep]}</span>
        </span>
        <span className="bidi-ltr shrink-0 font-mono tabular-nums text-[var(--muted-foreground)]">
          {progressPercent}%
        </span>
      </div>
      <div className="h-0.5 w-full bg-[var(--surface-muted)]">
        <div
          className="h-full bg-[var(--accent)] transition-transform duration-200 origin-left rtl:origin-right"
          style={{ transform: `scaleX(${currentStep / 4})` }}
        />
      </div>
    </div>
  );
}

export function DesktopStepRail({
  currentStep,
  maxReachedStep,
  form,
  isLocked,
  onSelectStep,
}: StepRailProps) {
  const { t } = useI18n();

  const steps: Array<{ id: WizardStep; num: string; label: string }> = [
    { id: 1, num: '01', label: t.steps.step1Short },
    { id: 2, num: '02', label: t.steps.step2Short },
    { id: 3, num: '03', label: t.steps.step3Short },
    { id: 4, num: '04', label: t.steps.step4Short },
  ];

  return (
    <aside className="hidden lg:flex lg:w-72 lg:shrink-0 lg:flex-col lg:gap-8">
      <nav aria-label={t.steps.progressHeading}>
        <h2 className="mb-3 text-xs font-semibold text-[var(--muted-foreground)]">
          {t.steps.progressHeading}
        </h2>
        <ol className="space-y-1">
          {steps.map((step) => {
            const isCurrent = step.id === currentStep;
            const isDone = step.id < currentStep && step.id <= maxReachedStep;
            const canClick = !isLocked && step.id <= maxReachedStep && step.id !== currentStep;

            return (
              <li key={step.id}>
                <button
                  type="button"
                  disabled={!canClick}
                  onClick={() => canClick && onSelectStep(step.id)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn(
                    'flex w-full min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-start text-sm transition-colors duration-150',
                    isCurrent
                      ? 'bg-[var(--accent-subtle)] font-semibold text-[var(--foreground)]'
                      : canClick
                        ? 'text-[var(--foreground)] hover:bg-[var(--surface-muted)] cursor-pointer'
                        : 'text-[var(--muted-foreground)] cursor-default',
                  )}
                >
                  <span
                    className={cn(
                      'bidi-ltr flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs tabular-nums',
                      isCurrent
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] font-bold'
                        : isDone
                          ? 'bg-[var(--success-subtle)] text-[var(--success)]'
                          : 'bg-[var(--surface-muted)] text-[var(--muted-foreground)]',
                    )}
                  >
                    {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : step.num}
                  </span>
                  <span className="truncate">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="border-t border-[var(--border)] pt-6">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">
          <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{t.steps.sessionSummaryHeading}</span>
        </div>

        <dl className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--muted-foreground)]">{t.steps.environmentLabel}</dt>
            <dd
              className={cn(
                'font-semibold',
                form.networkEnv === 'testnet'
                  ? 'text-[var(--warning)]'
                  : 'text-[var(--foreground)]',
              )}
            >
              {form.networkEnv === 'testnet' ? t.steps.envTestnet : t.steps.envMainnet}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--muted-foreground)]">{t.steps.networkLabel}</dt>
            <dd className="font-medium text-[var(--foreground)] truncate">
              {form.networkName}{' '}
              <span className="bidi-ltr font-mono text-[var(--muted-foreground)]">
                ({form.chainId})
              </span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--muted-foreground)]">{t.steps.assetLabel}</dt>
            <dd className="bidi-ltr font-mono font-medium text-[var(--foreground)]">
              {form.tokenSymbol}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--muted-foreground)]">{t.steps.treasuryLabel}</dt>
            <dd
              className={
                form.treasuryAddress
                  ? 'bidi-ltr font-mono text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)]'
              }
            >
              {form.treasuryAddress ? truncateAddress(form.treasuryAddress, 6, 4) : t.steps.notConfigured}
            </dd>
          </div>
        </dl>
      </div>
    </aside>
  );
}
