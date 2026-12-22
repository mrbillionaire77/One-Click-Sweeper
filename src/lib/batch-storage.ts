import { batchCheckpointSchema, type BatchCheckpoint } from '@/schemas/sweeper.schema';

const STORAGE_KEY = 'one-click-sweeper:batch:v1';

function isLegacyExecutionModePayload(parsed: unknown): boolean {
  return (
    typeof parsed === 'object' &&
    parsed !== null &&
    'executionMode' in parsed &&
    typeof (parsed as { executionMode?: unknown }).executionMode === 'string'
  );
}

/**
 * Loads the last saved public-only batch checkpoint from localStorage.
 * Strictly validates via Zod (.strict()); malformed, tampered, or legacy Dry-Run entries
 * are automatically purged from localStorage without throwing.
 */
export function loadSavedBatchCheckpoint(): BatchCheckpoint | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    const result = batchCheckpointSchema.safeParse(parsed);
    if (!result.success) {
      clearSavedBatchCheckpoint();
      return null;
    }
    return result.data;
  } catch {
    clearSavedBatchCheckpoint();
    return null;
  }
}

/**
 * Persists a strictly non-secret batch checkpoint to localStorage.
 * Validates through batchCheckpointSchema before saving to guarantee zero secrets can ever be written.
 */
export function saveBatchCheckpoint(checkpoint: BatchCheckpoint): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const validated = batchCheckpointSchema.parse(checkpoint);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedBatchCheckpoint(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted private browsing modes
  }
}

export function parseImportedBatchJson(rawJson: string):
  | { ok: true; checkpoint: BatchCheckpoint }
  | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (isLegacyExecutionModePayload(parsed)) {
      return {
        ok: false,
        error: 'Legacy checkpoint files from older versions are no longer supported.',
      };
    }
    const validated = batchCheckpointSchema.safeParse(parsed);
    if (!validated.success) {
      const first = validated.error.issues[0];
      return {
        ok: false,
        error: first
          ? `${first.path.join('.') || 'checkpoint'}: ${first.message}`
          : 'Invalid batch checkpoint format',
      };
    }
    return { ok: true, checkpoint: validated.data };
  } catch {
    return { ok: false, error: 'Malformed JSON file' };
  }
}

export function downloadBatchCheckpointJson(checkpoint: BatchCheckpoint): void {
  const validated = batchCheckpointSchema.parse(checkpoint);
  const blob = new Blob([JSON.stringify(validated, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `one-click-sweeper-batch-${validated.batchId}.json`;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
