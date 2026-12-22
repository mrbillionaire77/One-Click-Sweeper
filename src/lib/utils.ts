import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function truncateAddress(address: string, start = 6, end = 4): string {
  if (!address || address.length <= start + end + 3) {
    return address;
  }
  return `${address.slice(0, start)}…${address.slice(-end)}`;
}

export function chunkHexAddress(address: string): string[] {
  if (!address.startsWith('0x') || address.length !== 42) {
    return [address];
  }
  const body = address.slice(2);
  const chunks = ['0x'];
  for (let i = 0; i < body.length; i += 4) {
    chunks.push(body.slice(i, i + 4));
  }
  return chunks;
}

export function formatUsdFromMicros(micros: bigint): string {
  const negative = micros < 0n;
  const abs = negative ? -micros : micros;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n) / 10_000n; // 2 decimal places
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fracStr = frac.toString().padStart(2, '0');
  return `${negative ? '-' : ''}$${wholeStr}.${fracStr}`;
}

export function formatBpsAsPercent(bps: bigint): string {
  const whole = bps / 100n;
  const frac = bps % 100n;
  return `${whole.toString()}.${frac.toString().padStart(2, '0')}%`;
}

export function formatCompactToken(decimalStr: string, maxDecimals = 6): string {
  const [intPart, fracPart] = decimalStr.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (!fracPart) {
    return formattedInt;
  }
  const trimmed = fracPart.slice(0, maxDecimals).replace(/0+$/, '');
  return trimmed.length > 0 ? `${formattedInt}.${trimmed}` : formattedInt;
}

export function generateBatchId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

