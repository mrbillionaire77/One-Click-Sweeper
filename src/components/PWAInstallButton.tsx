import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useI18n } from '@/i18n';

export function PWAInstallButton() {
  const { t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosModal, setShowIosModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <Button
        variant="outline"
        size="sm"
        aria-label={t.header.installApp}
        title={t.header.installApp}
        className="h-10 w-10 px-0 sm:w-auto sm:px-3"
        onClick={() => void install()}
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{t.header.installApp}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          aria-label={t.header.installApp}
          title={t.header.installApp}
          className="h-10 w-10 px-0 sm:w-auto sm:px-3"
          onClick={() => setShowIosModal(true)}
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{t.header.installApp}</span>
        </Button>

        {showIosModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          >
            <div className="w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 id="ios-install-title" className="text-base font-semibold text-[var(--foreground)]">
                  {t.header.installIosTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIosModal(false)}
                  aria-label={t.header.close}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4 space-y-2 text-sm text-[var(--muted-foreground)]">
                <p>{t.header.installIosStep1}</p>
                <p>{t.header.installIosStep2}</p>
              </div>
              <div className="mt-5">
                <Button variant="primary" className="w-full" onClick={() => setShowIosModal(false)}>
                  {t.header.close}
                </Button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
