import type { XpubErrorCode } from './xpub-types';

/**
 * Dependency-free error helpers shared by the offline xpub engine, Web Worker,
 * and main-thread controller. Keeping this module free of crypto/viem imports
 * ensures the main-thread XpubShell chunk never pulls crypto libraries.
 */
export class XpubCodedError extends Error {
  public readonly code: XpubErrorCode;

  constructor(code: XpubErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Redacts any 64-hex private key sequences or xprv strings and bounds length
 * before any error message crosses the Web Worker postMessage boundary.
 */
export function sanitizeXpubErrorMessage(
  err: unknown,
  fallback = 'Unexpected offline worker error',
  maxLength = 220,
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;
  const cleaned = raw
    .replace(/0x[0-9a-fA-F]{64}/g, '[REDACTED_HEX]')
    .replace(/(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])/g, '[REDACTED_HEX]')
    .replace(/\bxprv[1-9A-HJ-NP-Za-km-z]{20,}\b/g, '[REDACTED_XPRV]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return fallback;
  }
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}
