import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';

interface PwaUpdateEventDetail {
  applyUpdate: () => void;
}

/**
 * Displays a non-intrusive prompt when a new PWA service worker version is waiting.
 * Automatically suppressed while an active scan/sweep session is running (suppressPrompt = true).
 */
export function PWAUpdateBanner({ suppressPrompt }: { suppressPrompt: boolean }) {
  const { t } = useI18n();
  const [applyFn, setApplyFn] = useState<(() => void) | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<PwaUpdateEventDetail>;
      if (custom.detail?.applyUpdate) {
        setApplyFn(() => custom.detail.applyUpdate);
        setDismissed(false);
      }
    };
    window.addEventListener('one-click-sweeper:pwa-update', handler);
    return () => window.removeEventListener('one-click-sweeper:pwa-update', handler);
  }, []);

  if (!applyFn || dismissed || suppressPrompt) {
    return null;
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 inset-x-4 z-40 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 shadow-lg"
    >
      <p className="text-sm font-medium text-[var(--foreground)]">{t.header.updateAvailable}</p>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => applyFn()}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t.header.updateReload}
        </Button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t.header.updateLater}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
