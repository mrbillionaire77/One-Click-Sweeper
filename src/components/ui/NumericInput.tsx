import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

interface NumericInputProps {
  id?: string;
  value: number;
  onCommit: (next: number) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  fallbackValue?: number;
  disabled?: boolean;
  className?: string;
  ariaInvalid?: boolean;
  ariaLabel?: string;
}

/**
 * Mobile-friendly numeric input that allows clearing/editing freely while focused
 * (never snapping mid-keystroke to 0 or fallback) and normalizes cleanly on blur.
 */
export function NumericInput({
  id,
  value,
  onCommit,
  min = 0,
  max,
  integer = false,
  fallbackValue,
  disabled = false,
  className,
  ariaInvalid,
  ariaLabel,
}: NumericInputProps) {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const clampValue = (num: number): number => {
    let next = integer ? Math.trunc(num) : num;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
  };

  const handleChange = (raw: string) => {
    // Allow empty string or valid numeric partial input while typing
    const pattern = integer ? /^\d*$/ : /^\d*\.?\d*$/;
    if (!pattern.test(raw)) {
      return;
    }
    setDraft(raw);

    if (raw === '' || raw === '.' || raw.endsWith('.')) {
      return;
    }

    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      onCommit(clampValue(parsed));
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const trimmed = draft.trim();
    if (trimmed === '' || trimmed === '.') {
      const normalized = clampValue(fallbackValue ?? min);
      onCommit(normalized);
      setDraft(String(normalized));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      const normalized = clampValue(fallbackValue ?? min);
      onCommit(normalized);
      setDraft(String(normalized));
      return;
    }
    const normalized = clampValue(parsed);
    onCommit(normalized);
    setDraft(String(normalized));
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      dir="ltr"
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      aria-invalid={ariaInvalid}
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setIsFocused(true)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className={cn(className)}
    />
  );
}
