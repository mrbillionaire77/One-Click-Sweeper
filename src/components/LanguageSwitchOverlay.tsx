import { BrandLogo } from '@/components/BrandLogo';
import { useI18n } from '@/i18n';
import { ar } from '@/i18n/ar';
import { en } from '@/i18n/en';

/**
 * Full-screen brand overlay displayed briefly (~950ms) when switching between
 * Arabic (RTL) and English (LTR) so direction changes apply cleanly underneath.
 */
export function LanguageSwitchOverlay() {
  const { isSwitchingLocale, targetLocale, locale } = useI18n();

  if (!isSwitchingLocale) {
    return null;
  }

  const activeTarget = targetLocale ?? locale;
  const targetCopy = activeTarget === 'ar' ? ar : en;

  return (
    <div
      key={`language-switch-${activeTarget}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="animate-lang-overlay fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--background)] px-6"
    >
      <div className="animate-lang-pop flex flex-col items-center gap-4">
        <BrandLogo size={64} />
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span dir="ltr" className="bidi-ltr text-lg font-bold tracking-tight text-[var(--foreground)]">
            {targetCopy.meta.brandName}
          </span>
          <span
            dir={activeTarget === 'ar' ? 'rtl' : 'ltr'}
            className="text-xs font-medium text-[var(--muted-foreground)]"
          >
            {targetCopy.header.switchingLanguage}
          </span>
        </div>
        <div className="mt-1 h-0.5 w-32 overflow-hidden rounded-full bg-[var(--surface-muted)]">
          <div
            className={
              activeTarget === 'ar'
                ? 'animate-lang-progress h-full w-full origin-right bg-[var(--accent)]'
                : 'animate-lang-progress h-full w-full origin-left bg-[var(--accent)]'
            }
          />
        </div>
      </div>
    </div>
  );
}
