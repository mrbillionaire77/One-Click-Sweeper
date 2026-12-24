import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AppRoute } from '@/features/docs/router';
import { XPUB_COPY } from '@/features/xpub/i18n/xpubCopy';
import { XpubWorkerController, XpubWorkerError } from '@/features/xpub/xpub-controller';
import type { XpubResult, XpubWordCount } from '@/features/xpub/xpub-types';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface XpubShellProps {
  onNavigate: (route: AppRoute) => void;
  onBusyChange: (busy: boolean) => void;
  onGuardChange: (shouldBlock: () => boolean, wipeBeforeLeave: () => void) => void;
}

/**
 * Isolated, lazy-loaded entry point for #/xpub (Offline Receiving Wallet & xpub Generator).
 * Zero imports from src/crypto/, zero network calls, zero persistent storage.
 */
export default function XpubShell({
  onNavigate,
  onBusyChange,
  onGuardChange,
}: XpubShellProps) {
  const { locale } = useI18n();
  const copy = XPUB_COPY[locale];

  const controllerRef = useRef<XpubWorkerController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new XpubWorkerController();
  }

  const [mode, setMode] = useState<'create' | 'extract'>('create');
  const [wordCount, setWordCount] = useState<XpubWordCount>(12);
  const [extractInput, setExtractInput] = useState('');
  const [showExtractInput, setShowExtractInput] = useState(false);

  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<XpubResult | null>(null);

  const [showMnemonic, setShowMnemonic] = useState(false);
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [copiedXpub, setCopiedXpub] = useState(false);
  const [clearClipboardOnWipe, setClearClipboardOnWipe] = useState(false);
  const [isWiped, setIsWiped] = useState(false);

  const copiedTimerRef = useRef<number | null>(null);

  const hasSensitiveState = result !== null || extractInput.trim().length > 0;

  const handleWipe = useCallback((clearClipboard: boolean) => {
    if (clearClipboard && typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText('').catch(() => {});
    }
    void controllerRef.current?.wipeAndTerminate();
    setResult(null);
    setExtractInput('');
    setShowExtractInput(false);
    setShowMnemonic(false);
    setBackupConfirmed(false);
    setCopiedXpub(false);
    setErrorMessage(null);
    setClearClipboardOnWipe(false);
    setIsWiped(true);
  }, []);

  const handleModeChange = useCallback(
    (next: 'create' | 'extract') => {
      if (isWorking || next === mode) {
        return;
      }
      if (hasSensitiveState) {
        void controllerRef.current?.wipeAndTerminate();
      }
      setResult(null);
      setExtractInput('');
      setShowExtractInput(false);
      setShowMnemonic(false);
      setBackupConfirmed(false);
      setCopiedXpub(false);
      setErrorMessage(null);
      setClearClipboardOnWipe(false);
      setIsWiped(false);
      setMode(next);
    },
    [hasSensitiveState, isWorking, mode],
  );

  // Terminate offline worker and clear timers/guards on unmount
  useEffect(() => {
    const ctrl = controllerRef.current;
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      void ctrl?.wipeAndTerminate();
      onBusyChange(false);
      onGuardChange(
        () => false,
        () => {},
      );
    };
  }, [onBusyChange, onGuardChange]);

  // Sync PWA update suppression and hash-route leave guard with sensitive state
  useEffect(() => {
    onBusyChange(hasSensitiveState || isWorking);
  }, [hasSensitiveState, isWorking, onBusyChange]);

  useEffect(() => {
    onGuardChange(
      () => hasSensitiveState || isWorking,
      () => handleWipe(false),
    );
  }, [hasSensitiveState, isWorking, handleWipe, onGuardChange]);

  // Browser tab close / reload guard whenever a mnemonic or un-wiped result is in memory
  useEffect(() => {
    if (!hasSensitiveState && !isWorking) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasSensitiveState, isWorking]);

  const handleCreateWallet = async () => {
    setErrorMessage(null);
    setIsWiped(false);
    setIsWorking(true);
    try {
      const created = await controllerRef.current!.createWallet(wordCount);
      setResult(created);
      setShowMnemonic(false);
      setBackupConfirmed(false);
      setCopiedXpub(false);
    } catch (err) {
      if (err instanceof XpubWorkerError && err.code === 'CANCELLED') {
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate wallet offline');
    } finally {
      setIsWorking(false);
    }
  };

  const handleExtractXpub = async () => {
    const raw = extractInput.trim();
    if (!raw) {
      setErrorMessage(
        locale === 'ar'
          ? 'يرجى إدخال عبارة استرداد BIP-39 صالحة (12 إلى 24 كلمة).'
          : 'Please enter a valid BIP-39 recovery phrase (12 to 24 words).',
      );
      return;
    }
    setErrorMessage(null);
    setIsWiped(false);
    setIsWorking(true);
    try {
      const extracted = await controllerRef.current!.extractXpub(raw);
      // Immediately clear raw mnemonic input from React state after offline extraction
      setExtractInput('');
      setShowExtractInput(false);
      setResult(extracted);
      setShowMnemonic(false);
      setBackupConfirmed(true);
      setCopiedXpub(false);
    } catch (err) {
      if (err instanceof XpubWorkerError && err.code === 'CANCELLED') {
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : 'Failed to extract xpub offline');
    } finally {
      setIsWorking(false);
    }
  };

  const canCopyXpub =
    !isWorking && result !== null && (result.mode === 'extract' || backupConfirmed);

  const handleCopyXpub = () => {
    if (!result || !canCopyXpub || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    void navigator.clipboard
      .writeText(result.xpub)
      .then(() => {
        setCopiedXpub(true);
        if (copiedTimerRef.current !== null) {
          window.clearTimeout(copiedTimerRef.current);
        }
        copiedTimerRef.current = window.setTimeout(() => setCopiedXpub(false), 2000);
      })
      .catch(() => {});
  };

  const generatedWords = result?.mode === 'create' ? result.mnemonic.split(' ') : [];

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6">
      {/* Persistent Offline Isolation Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-subtle)] px-4 py-3 text-xs text-[var(--foreground)]">
        <span className="inline-flex items-center gap-2 font-medium min-w-0">
          <WifiOff className="h-4 w-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
          <span>{copy.offlineBanner}</span>
        </span>
        <Button size="sm" variant="primary" onClick={() => onNavigate('/')}>
          {copy.backToWizard}
        </Button>
      </div>

      {/* Header */}
      <header className="space-y-2">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-6 w-6 text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
            {copy.title}
          </h1>
        </div>
        <p className="text-sm leading-relaxed text-[var(--muted-foreground)] max-w-3xl">
          {copy.subtitle}
        </p>
      </header>

      {/* Receiving Wallet Separation Warning */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-subtle)] p-4 text-xs leading-relaxed text-[var(--foreground)]"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold text-[var(--warning)]">{copy.walletSeparationTitle}</p>
          <p>{copy.walletSeparationBody}</p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label={copy.title}
        className="grid grid-cols-1 gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 sm:grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'create'}
          disabled={isWorking}
          onClick={() => handleModeChange('create')}
          className={cn(
            'min-h-[44px] rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            mode === 'create'
              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
              : 'text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]',
          )}
        >
          {copy.tabCreate}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'extract'}
          disabled={isWorking}
          onClick={() => handleModeChange('extract')}
          className={cn(
            'min-h-[44px] rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            mode === 'extract'
              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
              : 'text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]',
          )}
        >
          {copy.tabExtract}
        </button>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--destructive)]/40 bg-[var(--destructive-subtle)] p-4 text-xs text-[var(--destructive)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="break-words">{errorMessage}</p>
        </div>
      )}

      {/* Wiped Confirmation Banner */}
      {isWiped && !result && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-[var(--success)]/40 bg-[var(--success-subtle)] p-4 text-xs font-medium text-[var(--success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{copy.wipedBanner}</span>
        </div>
      )}

      {/* Active Mode Input Card */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
        {mode === 'create' ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--foreground)]">
                {copy.wordCountLabel}
              </span>
              <div className="grid grid-cols-2 gap-2.5 sm:max-w-md">
                {([12, 24] as const).map((count) => {
                  const active = wordCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setWordCount(count)}
                      className={cn(
                        'min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                      )}
                    >
                      {count === 12 ? copy.words12 : copy.words24}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-xs text-[var(--muted-foreground)]">{copy.passphraseDisclosure}</p>

            <div>
              <Button
                size="lg"
                variant="primary"
                disabled={isWorking}
                onClick={() => void handleCreateWallet()}
                className="w-full sm:w-auto"
              >
                {isWorking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{copy.generatingCta}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.generateCta}</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="xpub-extract-mnemonic"
                className="text-xs font-semibold text-[var(--foreground)]"
              >
                {copy.extractLabel}
              </label>
              <button
                type="button"
                onClick={() => setShowExtractInput((prev) => !prev)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                {showExtractInput ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.hidePhrase}</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.showPhrase}</span>
                  </>
                )}
              </button>
            </div>

            <textarea
              id="xpub-extract-mnemonic"
              rows={3}
              dir="ltr"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={extractInput}
              onChange={(e) => setExtractInput(e.target.value)}
              placeholder={copy.extractPlaceholder}
              className={cn(
                'bidi-ltr w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-3 font-mono text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                !showExtractInput && extractInput.length > 0 && 'secret-textarea-masked',
              )}
            />

            <div className="space-y-1 text-xs text-[var(--muted-foreground)]">
              <p>{copy.extractHint}</p>
              <p>{copy.passphraseDisclosure}</p>
            </div>

            <div>
              <Button
                size="lg"
                variant="primary"
                disabled={isWorking || extractInput.trim().length === 0}
                onClick={() => void handleExtractXpub()}
                className="w-full sm:w-auto"
              >
                {isWorking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{copy.extractingCta}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.extractCta}</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Generated Mnemonic Section (Create Mode ONLY — mnemonic clipboard export disabled) */}
      {result?.mode === 'create' && (
        <section className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {copy.mnemonicCardTitle}
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">{copy.mnemonicCardHint}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowMnemonic((prev) => !prev)}
            >
              {showMnemonic ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.hidePhrase}</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.showPhrase}</span>
                </>
              )}
            </Button>
          </div>

          <div
            dir="ltr"
            className="bidi-ltr grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4"
          >
            {generatedWords.map((word, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs"
              >
                <span className="w-5 text-end tabular-nums text-[var(--muted-foreground)] select-none">
                  {idx + 1}.
                </span>
                <span
                  className={cn(
                    'font-semibold text-[var(--foreground)] truncate',
                    !showMnemonic && 'select-none tracking-widest text-[var(--muted-foreground)]',
                  )}
                >
                  {showMnemonic ? word : '•••••'}
                </span>
              </div>
            ))}
          </div>

          <p className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span>{copy.noCopyNotice}</span>
          </p>

          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={backupConfirmed}
              onChange={(e) => setBackupConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)] cursor-pointer"
            />
            <span>{copy.backupConfirmCheckbox}</span>
          </label>
        </section>
      )}

      {/* Derived xpub Output + Backend Warning + #0–#4 Verification Table */}
      {result && (
        <section className="space-y-6">
          {/* xpub Output Card */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {copy.xpubOutputTitle}
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--success)]/35 bg-[var(--success-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--success)]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{copy.xpubOnlyBadge}</span>
              </span>
            </div>

            <div
              dir="ltr"
              className="bidi-ltr rounded-lg border border-[var(--border)] bg-[var(--background)] p-3.5 font-mono text-xs sm:text-sm leading-relaxed text-[var(--foreground)] break-all select-all"
            >
              {result.xpub}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--muted-foreground)]">
                {canCopyXpub ? copy.passphraseDisclosure : copy.copyLockedHint}
              </p>
              <Button
                size="md"
                variant="primary"
                disabled={!canCopyXpub}
                onClick={handleCopyXpub}
                className="w-full sm:w-auto"
              >
                {copiedXpub ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.copiedXpub}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.copyXpub}</span>
                  </>
                )}
              </Button>
            </div>

            {/* Critical Backend deriveChild(i) Warning directly adjacent to xpub */}
            <div
              role="note"
              className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-subtle)] p-4 text-xs leading-relaxed text-[var(--foreground)] space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-semibold text-[var(--warning)]">{copy.backendWarningTitle}</p>
                  <p>{copy.backendWarningBody}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
                <div className="rounded-lg border border-[var(--success)]/35 bg-[var(--background)] px-3 py-2">
                  <span className="font-semibold text-[var(--success)]">{copy.backendUseLabel} </span>
                  <code dir="ltr" className="bidi-ltr font-mono text-[11px] text-[var(--foreground)]">
                    hdNode.deriveChild(i)
                  </code>
                </div>
                <div className="rounded-lg border border-[var(--destructive)]/35 bg-[var(--background)] px-3 py-2">
                  <span className="font-semibold text-[var(--destructive)]">
                    {copy.backendAvoidLabel}{' '}
                  </span>
                  <code dir="ltr" className="bidi-ltr font-mono text-[11px] text-[var(--foreground)]">
                    hdNode.derive(&quot;m/0/i&quot;)
                  </code>
                </div>
              </div>
            </div>
          </div>

          {/* Preview Addresses #0–#4 */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {copy.previewTitle}
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">{copy.previewSubtitle}</p>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-[var(--border)]">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]">
                    <th className="px-3 py-2.5 text-start font-medium">{copy.colIndex}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{copy.colPath}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{copy.colAddress}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{copy.colRole}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {result.previewAddresses.map((entry) => (
                    <tr key={entry.index} className="hover:bg-[var(--surface-muted)]/40">
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--accent)] font-semibold">
                        <span dir="ltr" className="bidi-ltr">
                          #{entry.index}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--muted-foreground)]">
                        <span dir="ltr" className="bidi-ltr">
                          {entry.derivationPath}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--foreground)]">
                        <span dir="ltr" className="bidi-ltr select-all">
                          {entry.address}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--muted-foreground)]">
                        {entry.index === 0 ? copy.roleIndex0 : copy.roleDeposit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (375px safe, zero horizontal overflow) */}
            <div className="space-y-2.5 md:hidden">
              {result.previewAddresses.map((entry) => (
                <div
                  key={entry.index}
                  className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span dir="ltr" className="bidi-ltr font-mono font-semibold text-[var(--accent)]">
                      #{entry.index}
                    </span>
                    <span
                      dir="ltr"
                      className="bidi-ltr font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]"
                    >
                      {entry.derivationPath}
                    </span>
                  </div>
                  <div
                    dir="ltr"
                    className="bidi-ltr font-mono text-xs tabular-nums text-[var(--foreground)] break-all select-all"
                  >
                    {entry.address}
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {entry.index === 0 ? copy.roleIndex0 : copy.roleDeposit}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* End-of-Session Memory Hygiene & Honest Browser Disclosure */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">{copy.wipeTitle}</h2>
          <p className="text-xs text-[var(--muted-foreground)]">{copy.wipeDesc}</p>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3.5 text-xs leading-relaxed text-[var(--muted-foreground)] space-y-1">
          <p className="font-semibold text-[var(--foreground)]">{copy.memoryDisclosureTitle}</p>
          <p>{copy.memoryDisclosureBody}</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs text-[var(--muted-foreground)]">
            <input
              type="checkbox"
              checked={clearClipboardOnWipe}
              onChange={(e) => setClearClipboardOnWipe(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[var(--accent)] cursor-pointer"
            />
            <span>{copy.clearClipboardCheckbox}</span>
          </label>

          <Button
            variant="destructive"
            size="md"
            disabled={!hasSensitiveState && !clearClipboardOnWipe}
            onClick={() => handleWipe(clearClipboardOnWipe)}
            className="w-full sm:w-auto"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{copy.wipeButton}</span>
          </Button>
        </div>
      </section>
    </main>
  );
}
