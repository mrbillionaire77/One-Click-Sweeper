import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { isAddress } from '@/lib/evm-utils';
import { MAX_SCAN_ADDRESSES } from '@/crypto/networks';
import { z } from 'zod';

z.config({ jitless: true });

export const httpsRpcUrlSchema = z
  .string()
  .trim()
  .min(1, 'RPC URL is required')
  .refine((val) => {
    try {
      const parsed = new URL(val);
      if (parsed.protocol !== 'https:') {
        return false;
      }
      if (parsed.username || parsed.password) {
        return false;
      }
      if (!parsed.hostname || parsed.hostname.length < 3) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }, 'RPC URL must be a valid HTTPS endpoint without embedded credentials');

export const evmAddressSchema = z
  .string()
  .trim()
  .refine((val) => isAddress(val), 'Must be a valid EVM 0x address');

export const privateKeyHexSchema = z
  .string()
  .trim()
  .refine(
    (val) => /^0x[0-9a-fA-F]{64}$/.test(val),
    'Private key must be 0x followed by 64 hexadecimal characters',
  );

export function normalizeMnemonic(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export const mnemonicSchema = z
  .string()
  .transform(normalizeMnemonic)
  .refine((val) => {
    const words = val.split(' ').filter(Boolean);
    return [12, 15, 18, 21, 24].includes(words.length);
  }, 'Mnemonic must contain 12, 15, 18, 21, or 24 BIP-39 words')
  .refine(
    (val) => validateMnemonic(val, wordlist),
    'Invalid BIP-39 recovery phrase checksum or unrecognized word',
  );

export const sweepSetupSchema = z
  .object({
    networkEnv: z.enum(['mainnet', 'testnet']),
    networkPreset: z.enum(['bsc', 'base', 'arbitrum', 'baseSepolia', 'bscTestnet', 'custom']),
    rpcUrl: httpsRpcUrlSchema,
    chainId: z.number().int().positive().max(2_147_483_647),
    networkName: z.string().trim().min(1).max(64),
    nativeSymbol: z.string().trim().min(1).max(12),
    explorerUrl: z.string().trim().optional(),
    useMulticall3: z.boolean(),
    l1DataFeeBufferWei: z.bigint().min(0n),

    tokenPreset: z.enum(['usdt', 'usdc', 'native', 'custom_erc20']),
    tokenAddress: z.string().trim().optional(),
    tokenSymbol: z.string().trim().min(1).max(16),
    tokenDecimals: z.number().int().min(0).max(18),
    tokenUsdPrice: z.number().min(0).max(10_000_000),
    nativeUsdPrice: z.number().min(0).max(10_000_000),

    reuseLoadedSession: z.boolean().optional(),
    hasLoadedCustomFunderKey: z.boolean().optional(),
    mnemonic: z.string(),
    startIndex: z.number().int().min(0).max(1_000_000),
    endIndex: z.number().int().min(0).max(1_000_000),

    gasFunderMode: z.enum(['index0', 'customKey']),
    gasFunderPrivateKey: z.string().trim().optional(),
    treasuryAddress: evmAddressSchema,

    minSweepUsd: z.number().min(0).max(1_000_000),
    maxGwei: z.number().min(0.0001).max(10_000),
    maxGasRatioPercent: z.number().min(0.1).max(100),
  })
  .superRefine((data, ctx) => {
    const trimmedMnemonic = data.mnemonic.trim();
    const shouldValidateMnemonic = !data.reuseLoadedSession || trimmedMnemonic.length > 0;
    if (shouldValidateMnemonic) {
      const check = mnemonicSchema.safeParse(data.mnemonic);
      if (!check.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['mnemonic'],
          message: check.error.issues[0]?.message ?? 'Invalid BIP-39 recovery phrase',
        });
      }
    }

    if (data.endIndex < data.startIndex) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endIndex'],
        message: 'End index must be greater than or equal to start index',
      });
    }
    if (data.endIndex - data.startIndex + 1 > MAX_SCAN_ADDRESSES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endIndex'],
        message: `Scan window cannot exceed ${MAX_SCAN_ADDRESSES} addresses per batch`,
      });
    }
    if (data.tokenPreset !== 'native') {
      if (!data.tokenAddress || !isAddress(data.tokenAddress)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tokenAddress'],
          message: 'Valid ERC-20 token contract address is required',
        });
      }
    }
    if (data.gasFunderMode === 'customKey') {
      const providedKey = (data.gasFunderPrivateKey ?? '').trim();
      const canReuseFunderKey =
        Boolean(data.reuseLoadedSession) &&
        Boolean(data.hasLoadedCustomFunderKey) &&
        providedKey.length === 0;
      if (!canReuseFunderKey) {
        const pkCheck = privateKeyHexSchema.safeParse(providedKey);
        if (!pkCheck.success) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['gasFunderPrivateKey'],
            message: pkCheck.error.issues[0]?.message ?? 'Invalid gas funder private key',
          });
        }
      }
    }
  });

export type SweepSetupInput = z.infer<typeof sweepSetupSchema>;

export const sweepItemStatusSchema = z.enum([
  'PENDING_GAS',
  'GAS_SENT',
  'SWEEP_SENT',
  'DONE',
  'SKIPPED',
  'FAILED',
]);

export type SweepItemStatus = z.infer<typeof sweepItemStatusSchema>;

/**
 * Strictly non-secret batch checkpoint schema (.strict() rejects mnemonic/privateKey/legacy executionMode fields).
 */
export const batchCheckpointItemSchema = z
  .object({
    index: z.number().int().min(0).max(1_000_000),
    derivationPath: z.string().regex(/^m\/44'\/60'\/0'\/0\/\d+$/),
    address: evmAddressSchema,
    status: sweepItemStatusSchema,
    amountRaw: z.string().regex(/^\d+$/),
    gasTopUpRaw: z.string().regex(/^\d+$/),
    gasTxHash: z
      .string()
      .regex(/^0x[0-9a-fA-F]{64}$/)
      .optional(),
    sweepTxHash: z
      .string()
      .regex(/^0x[0-9a-fA-F]{64}$/)
      .optional(),
    lastError: z.string().max(400).optional(),
    updatedAt: z.string(),
  })
  .strict();

export const batchCheckpointSchema = z
  .object({
    schemaVersion: z.literal(1),
    batchId: z.string().min(6).max(64),
    createdAt: z.string(),
    updatedAt: z.string(),
    networkEnv: z.enum(['mainnet', 'testnet']),
    chainId: z.number().int().positive(),
    networkName: z.string().min(1).max(64),
    assetMode: z.enum(['erc20', 'native']),
    tokenSymbol: z.string().min(1).max(16),
    tokenDecimals: z.number().int().min(0).max(18),
    tokenAddress: evmAddressSchema.optional(),
    treasuryAddress: evmAddressSchema,
    gasFunderMode: z.enum(['index0', 'customKey']),
    items: z.array(batchCheckpointItemSchema).max(MAX_SCAN_ADDRESSES),
  })
  .strict();

export type BatchCheckpointItem = z.infer<typeof batchCheckpointItemSchema>;
export type BatchCheckpoint = z.infer<typeof batchCheckpointSchema>;
