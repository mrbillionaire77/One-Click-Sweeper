import { getAddress as viemGetAddress, isAddress as viemIsAddress } from 'viem/utils';

/**
 * Lightweight main-thread EVM helpers so the UI bundle never imports the full `viem` barrel.
 * All RPC clients, chains, ABIs, and signing stay strictly isolated inside the Web Worker.
 */
export function isAddress(value: string): value is `0x${string}` {
  return viemIsAddress(value);
}

export function getAddress(value: string): `0x${string}` {
  return viemGetAddress(value);
}

/**
 * Exact pure-bigint base-unit formatter (matches viem's formatUnits without pulling viem core).
 */
export function formatUnits(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const display = abs.toString().padStart(decimals + 1, '0');
  if (decimals === 0) {
    return `${negative ? '-' : ''}${display}`;
  }
  const integer = display.slice(0, display.length - decimals) || '0';
  const fraction = display.slice(display.length - decimals).replace(/0+$/, '');
  return `${negative ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`;
}
