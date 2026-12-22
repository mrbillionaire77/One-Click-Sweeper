import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ar } from './ar';
import { en } from './en';
import type { Direction, Locale, Translations } from './types';

interface I18nContextValue {
  locale: Locale;
  dir: Direction;
  t: Translations;
  isSwitchingLocale: boolean;
  targetLocale: Locale | null;
  changeLocale: (next: Locale) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const LOCALE_STORAGE_KEY = 'one-click-sweeper:locale';

// Apply locale & dir flips while concealed behind the full-screen brand overlay
const APPLY_LOCALE_DELAY_MS = 180;
const OVERLAY_TOTAL_DURATION_MS = 950;

function resolveInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  if (typeof navigator !== 'undefined') {
    const preferred = navigator.languages?.[0] ?? navigator.language ?? 'en';
    if (preferred.toLowerCase().startsWith('ar')) {
      return 'ar';
    }
  }
  return 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(resolveInitialLocale);
  const [isSwitchingLocale, setIsSwitchingLocale] = useState(false);
  const [targetLocale, setTargetLocale] = useState<Locale | null>(null);
  const applyTimerRef = useRef<number | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  const dir: Direction = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  useEffect(() => {
    return () => {
      if (applyTimerRef.current !== null) window.clearTimeout(applyTimerRef.current);
      if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
    };
  }, []);

  const changeLocale = useCallback(
    (next: Locale) => {
      if (next === locale && !isSwitchingLocale) return;

      if (applyTimerRef.current !== null) window.clearTimeout(applyTimerRef.current);
      if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);

      setTargetLocale(next);
      setIsSwitchingLocale(true);

      applyTimerRef.current = window.setTimeout(() => {
        document.documentElement.lang = next;
        document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
        setLocaleState(next);
        try {
          window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
        } catch {
          // Ignore storage errors
        }
        applyTimerRef.current = null;
      }, APPLY_LOCALE_DELAY_MS);

      dismissTimerRef.current = window.setTimeout(() => {
        setIsSwitchingLocale(false);
        setTargetLocale(null);
        dismissTimerRef.current = null;
      }, OVERLAY_TOTAL_DURATION_MS);
    },
    [locale, isSwitchingLocale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      dir,
      t: locale === 'ar' ? ar : en,
      isSwitchingLocale,
      targetLocale,
      changeLocale,
    }),
    [locale, dir, isSwitchingLocale, targetLocale, changeLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
