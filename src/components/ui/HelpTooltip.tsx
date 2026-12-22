import { HelpCircle, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface HelpTooltipProps {
  content: string;
  label: string;
  align?: 'start' | 'end';
  className?: string;
}

/**
 * Lightweight, accessible contextual ? help popover matching One-Click-Key restraint.
 * - Click/tap toggle (mobile-safe, zero hover-only traps)
 * - Dismisses on outside click or Escape
 * - Zero horizontal overflow at 375px in EN (LTR) & AR (RTL)
 */
export function HelpTooltip({
  content,
  label,
  align = 'start',
  className,
}: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <span ref={containerRef} className={cn('relative inline-flex items-center', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={label}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={cn(
          'inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--muted-foreground)] transition-colors hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] cursor-pointer',
          open && 'text-[var(--accent)]',
        )}
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={label}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={cn(
            'fixed inset-x-4 bottom-4 z-50 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-3.5 text-xs font-normal leading-relaxed text-[var(--foreground)] shadow-xl',
            'sm:absolute sm:inset-auto sm:bottom-full sm:mb-2 sm:w-72 sm:max-w-[calc(100vw-2rem)]',
            align === 'end' ? 'sm:end-0' : 'sm:start-0',
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-start">{content}</p>
            <button
              type="button"
              aria-label="Close help"
              onClick={() => setOpen(false)}
              className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] sm:hidden cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </span>
  );
}
