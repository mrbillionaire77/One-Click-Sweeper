import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DEMO_DERIVED_ADDRESSES,
  DEMO_GAS_MODELS,
  DEMO_STATE_STEPS,
} from '@/features/docs/data/demoData';
import { DOCS_COPY } from '@/features/docs/i18n/docsCopy';
import { routeToHash, type AppRoute, type DocsRoute } from '@/features/docs/router';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface DocsShellProps {
  route: DocsRoute;
  onNavigate: (route: AppRoute) => void;
}

/**
 * Isolated, lazy-loaded entry point for the #/docs Interactive Beginner's Guide.
 * Strictly zero imports from src/crypto/ — powered exclusively by static demo fixtures.
 */
export default function DocsShell({ route, onNavigate }: DocsShellProps) {
  const { locale, dir } = useI18n();
  const copy = DOCS_COPY[locale];

  // Lesson 1 interactive state
  const [selectedDemoIdx, setSelectedDemoIdx] = useState(0);

  // Lesson 2 interactive state
  const [demoChainId, setDemoChainId] = useState<'bsc' | 'base' | 'arbitrum'>('bsc');
  const [existingNativeGas, setExistingNativeGas] = useState(0.00002);

  // Lesson 3 interactive state
  const [demoMinUsd, setDemoMinUsd] = useState(5);
  const [demoMaxGasRatio, setDemoMaxGasRatio] = useState(5);
  const [demoGasCostUsd, setDemoGasCostUsd] = useState(0.35);

  // Lesson 4 interactive state
  const [demoStepIdx, setDemoStepIdx] = useState(0);

  const selectedDerived = DEMO_DERIVED_ADDRESSES[selectedDemoIdx] ?? DEMO_DERIVED_ADDRESSES[0];
  const selectedGasModel =
    DEMO_GAS_MODELS.find((m) => m.id === demoChainId) ?? DEMO_GAS_MODELS[0];
  const exactTopUpDelta = Math.max(0, selectedGasModel.requiredGasNative - existingNativeGas);

  const currentLessonIndex = copy.lessons.findIndex((l) => l.route === route);
  const prevRoute: DocsRoute | null =
    currentLessonIndex > 0 ? copy.lessons[currentLessonIndex - 1].route : currentLessonIndex === 0 ? '/docs' : null;
  const nextRoute: DocsRoute | null =
    currentLessonIndex >= 0 && currentLessonIndex < copy.lessons.length - 1
      ? copy.lessons[currentLessonIndex + 1].route
      : null;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      {/* Persistent Static Demo Banner */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-subtle)] px-4 py-3 text-xs text-[var(--foreground)]">
        <span className="inline-flex items-center gap-2 font-medium">
          <Info className="h-4 w-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
          <span>{copy.demoBanner}</span>
        </span>
        <Button size="sm" variant="primary" onClick={() => onNavigate('/')}>
          {copy.backToWizard}
        </Button>
      </div>

      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        {/* Docs Navigation Rail */}
        <aside className="lg:w-72 lg:shrink-0 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--muted-foreground)]">
            <BookOpen className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>{copy.lessonsHeading}</span>
          </div>

          <nav aria-label={copy.lessonsHeading} className="space-y-1">
            <a
              href={routeToHash('/docs')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/docs');
              }}
              className={cn(
                'flex min-h-[42px] items-center rounded-lg px-3 py-2 text-sm transition-colors',
                route === '/docs'
                  ? 'bg-[var(--accent-subtle)] font-semibold text-[var(--foreground)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]',
              )}
            >
              {copy.overviewNav}
            </a>

            {copy.lessons.map((lesson) => {
              const active = route === lesson.route;
              return (
                <a
                  key={lesson.route}
                  href={routeToHash(lesson.route)}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(lesson.route);
                  }}
                  className={cn(
                    'flex min-h-[42px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
                    active
                      ? 'bg-[var(--accent-subtle)] font-semibold text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]',
                  )}
                >
                  <span className="bidi-ltr font-mono text-xs text-[var(--accent)]">
                    {lesson.num}
                  </span>
                  <span className="truncate">{lesson.shortTitle}</span>
                </a>
              );
            })}
          </nav>
        </aside>

        {/* Docs Content Column */}
        <article className="min-w-0 flex-1 space-y-8">
          {route === '/docs' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  {copy.overviewTitle}
                </h1>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--muted-foreground)] max-w-2xl">
                  {copy.overviewSubtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {copy.lessons.map((lesson) => (
                  <button
                    key={lesson.route}
                    type="button"
                    onClick={() => onNavigate(lesson.route)}
                    className="flex flex-col items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-start hover:border-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <span className="bidi-ltr font-mono text-xs font-semibold text-[var(--accent)]">
                      {lesson.num}
                    </span>
                    <h2 className="text-base font-semibold text-[var(--foreground)]">
                      {lesson.shortTitle}
                    </h2>
                    <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                      {lesson.summary}
                    </p>
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 pt-2">
                <div className="flex flex-wrap gap-3">
                  <Button size="lg" variant="primary" onClick={() => onNavigate('/docs/setup/1')}>
                    {copy.startLesson1}
                  </Button>
                  <Button size="lg" variant="outline" onClick={() => onNavigate('/')}>
                    {copy.openWizardTestnet}
                  </Button>
                </div>
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)] max-w-2xl">
                  {copy.testnetCtaNote}
                </p>
              </div>
            </div>
          )}

          {route === '/docs/setup/1' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  {copy.lesson1.title}
                </h1>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson1.intro}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {copy.lesson1.separationTitle}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson1.separationBody}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {copy.lesson1.explorerTitle}
                </h2>

                <div className="space-y-2">
                  <span className="block text-xs text-[var(--muted-foreground)]">
                    {copy.lesson1.selectIndexLabel}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {DEMO_DERIVED_ADDRESSES.map((item) => (
                      <button
                        key={item.index}
                        type="button"
                        onClick={() => setSelectedDemoIdx(item.index)}
                        className={cn(
                          'bidi-ltr min-h-[40px] min-w-[48px] rounded-lg border px-3 font-mono text-xs font-semibold cursor-pointer transition-colors',
                          selectedDemoIdx === item.index
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:border-[var(--border-strong)]',
                        )}
                      >
                        #{item.index}
                      </button>
                    ))}
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-[var(--muted-foreground)]">
                      {copy.lesson1.derivedPathLabel}
                    </dt>
                    <dd className="bidi-ltr mt-1 font-mono text-sm font-semibold text-[var(--accent)]">
                      {selectedDerived.path}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted-foreground)]">{copy.lesson1.roleLabel}</dt>
                    <dd className="mt-1 font-medium text-[var(--foreground)]">
                      {locale === 'ar' ? selectedDerived.roleAr : selectedDerived.roleEn}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[var(--muted-foreground)]">
                      {copy.lesson1.derivedAddressLabel}
                    </dt>
                    <dd className="bidi-ltr mt-1 break-all rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs text-[var(--foreground)]">
                      {selectedDerived.address}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

          {route === '/docs/setup/2' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  {copy.lesson2.title}
                </h1>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson2.intro}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {copy.lesson2.calculatorTitle}
                </h2>

                <div className="flex flex-wrap gap-2">
                  {DEMO_GAS_MODELS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDemoChainId(m.id)}
                      className={cn(
                        'min-h-[40px] rounded-lg border px-3.5 text-xs font-semibold cursor-pointer transition-colors',
                        demoChainId === m.id
                          ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]',
                      )}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>

                <p className="text-xs text-[var(--muted-foreground)]">
                  {locale === 'ar'
                    ? selectedGasModel.l1BufferNoteAr
                    : selectedGasModel.l1BufferNoteEn}
                </p>

                <label className="block space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted-foreground)]">
                      {copy.lesson2.existingGasLabel}
                    </span>
                    <span className="bidi-ltr font-mono font-semibold tabular-nums text-[var(--foreground)]">
                      {existingNativeGas.toFixed(6)} {selectedGasModel.symbol}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.0001}
                    step={0.000004}
                    value={existingNativeGas}
                    onChange={(e) => setExistingNativeGas(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </label>

                <dl className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-[var(--muted-foreground)]">
                      {copy.lesson2.requiredGasLabel}
                    </dt>
                    <dd className="bidi-ltr mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
                      {selectedGasModel.requiredGasNative.toFixed(6)} {selectedGasModel.symbol}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted-foreground)]">
                      {copy.lesson2.exactTopUpLabel}
                    </dt>
                    <dd className="bidi-ltr mt-1 font-mono text-sm font-bold tabular-nums text-[var(--accent)]">
                      {exactTopUpDelta.toFixed(6)} {selectedGasModel.symbol}
                    </dd>
                  </div>
                </dl>

                {exactTopUpDelta === 0 && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{copy.lesson2.savedNotice}</span>
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {copy.lesson2.funderGuardTitle}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson2.funderGuardBody}
                </p>
              </div>
            </div>
          )}

          {route === '/docs/setup/3' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  {copy.lesson3.title}
                </h1>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson3.intro}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {copy.lesson3.simulatorTitle}
                </h2>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <label className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--muted-foreground)]">
                        {copy.lesson3.minUsdLabel}
                      </span>
                      <span className="bidi-ltr font-mono font-semibold">${demoMinUsd}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      step={1}
                      value={demoMinUsd}
                      onChange={(e) => setDemoMinUsd(Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--muted-foreground)]">
                        {copy.lesson3.maxGasRatioLabel}
                      </span>
                      <span className="bidi-ltr font-mono font-semibold">{demoMaxGasRatio}%</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={1}
                      value={demoMaxGasRatio}
                      onChange={(e) => setDemoMaxGasRatio(Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--muted-foreground)]">
                        {copy.lesson3.estGasUsdLabel}
                      </span>
                      <span className="bidi-ltr font-mono font-semibold">
                        ${demoGasCostUsd.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={3}
                      step={0.05}
                      value={demoGasCostUsd}
                      onChange={(e) => setDemoGasCostUsd(Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </label>
                </div>

                <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                  {DEMO_DERIVED_ADDRESSES.slice(1).map((item) => {
                    const ratioPct = item.usdtBalance > 0 ? (demoGasCostUsd / item.usdtBalance) * 100 : 100;
                    const eligible =
                      item.usdtBalance >= demoMinUsd && ratioPct <= demoMaxGasRatio;
                    return (
                      <div
                        key={item.index}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                      >
                        <div>
                          <span className="bidi-ltr font-mono font-semibold text-[var(--foreground)]">
                            {item.path}
                          </span>
                          <span aria-hidden="true" className="mx-2 text-[var(--border-strong)]">
                            ·
                          </span>
                          <span className="bidi-ltr font-mono tabular-nums text-[var(--foreground)]">
                            ${item.usdtBalance.toFixed(2)} USDT
                          </span>
                          <span aria-hidden="true" className="mx-2 text-[var(--border-strong)]">
                            ·
                          </span>
                          <span className="bidi-ltr font-mono tabular-nums text-[var(--muted-foreground)]">
                            gas {ratioPct.toFixed(2)}%
                          </span>
                        </div>
                        <span
                          className={cn(
                            'font-semibold',
                            eligible ? 'text-[var(--success)]' : 'text-[var(--warning)]',
                          )}
                        >
                          {eligible ? copy.lesson3.eligibleLabel : copy.lesson3.filteredLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {route === '/docs/setup/4' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                  {copy.lesson4.title}
                </h1>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson4.intro}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {copy.lesson4.stepperTitle}
                </h2>

                <div className="flex flex-wrap gap-2">
                  {DEMO_STATE_STEPS.map((st, idx) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setDemoStepIdx(idx)}
                      className={cn(
                        'bidi-ltr min-h-[40px] rounded-lg border px-3 font-mono text-xs font-semibold cursor-pointer transition-colors',
                        demoStepIdx === idx
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]',
                      )}
                    >
                      {st.id}
                    </button>
                  ))}
                </div>

                {(() => {
                  const active = DEMO_STATE_STEPS[demoStepIdx] ?? DEMO_STATE_STEPS[0];
                  return (
                    <div className="space-y-2 border-t border-[var(--border)] pt-4">
                      <h3 className="text-sm font-semibold text-[var(--foreground)]">
                        {locale === 'ar' ? active.arTitle : active.enTitle}
                      </h3>
                      <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                        {locale === 'ar' ? active.arDesc : active.enDesc}
                      </p>
                      {(active.gasTx || active.sweepTx) && (
                        <div className="bidi-ltr flex flex-wrap gap-4 pt-1 font-mono text-[11px] text-[var(--muted-foreground)]">
                          {active.gasTx && <span>gasTxHash: {active.gasTx}</span>}
                          {active.sweepTx && <span>sweepTxHash: {active.sweepTx}</span>}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-subtle)] p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--warning)]">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{copy.lesson4.cexWarningTitle}</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--warning)]">
                  {copy.lesson4.cexWarningBody}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>{copy.lesson4.devtoolsTitle}</span>
                </div>
                <ol className="list-decimal ps-5 space-y-1.5 text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {copy.lesson4.devtoolsSteps.map((stepText, idx) => (
                    <li key={idx}>{stepText}</li>
                  ))}
                </ol>
              </div>
            </div>
          )}

          {/* Lesson Pagination */}
          {route !== '/docs' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-6">
              {prevRoute ? (
                <Button variant="outline" onClick={() => onNavigate(prevRoute)}>
                  {dir === 'rtl' ? (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{copy.prevLesson}</span>
                </Button>
              ) : (
                <span />
              )}

              {nextRoute ? (
                <Button variant="primary" onClick={() => onNavigate(nextRoute)}>
                  <span>{copy.nextLesson}</span>
                  {dir === 'rtl' ? (
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>
              ) : (
                <div className="flex flex-col items-end gap-1.5">
                  <Button variant="primary" onClick={() => onNavigate('/')}>
                    {copy.openWizardTestnet}
                  </Button>
                  <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)] max-w-sm text-end">
                    {copy.testnetCtaNote}
                  </p>
                </div>
              )}
            </div>
          )}
        </article>
      </div>
    </main>
  );
}
