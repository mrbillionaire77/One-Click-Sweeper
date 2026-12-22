import type { AssetMode, GasFunderMode } from '@/crypto/sweep-math';
import type { SweepItemStatus } from '@/schemas/sweeper.schema';

export interface SerializedRawAccount {
  index: number;
  derivationPath: string;
  address: `0x${string}`;
  tokenBalanceRaw: string;
  nativeBalanceRaw: string;
}

export interface ChainlinkFeedRequest {
  address: `0x${string}`;
  decimals: number;
}

export interface ScanRequestPayload {
  rpcUrl: string;
  chainId: number;
  networkName: string;
  nativeSymbol: string;
  useMulticall3: boolean;
  multicall3Address: `0x${string}`;
  l1DataFeeBufferWei: string;
  erc20GasLimit: string;
  nativeGasLimit: string;
  chainlinkNativeUsdFeed?: ChainlinkFeedRequest;

  assetMode: AssetMode;
  tokenAddress?: `0x${string}`;
  tokenDecimals: number;
  readTokenMetadata?: boolean;

  reuseLoadedSession?: boolean;
  mnemonic?: string;
  startIndex: number;
  endIndex: number;
  gasFunderMode: GasFunderMode;
  gasFunderPrivateKey?: string;
}

export interface CheckFunderRequestPayload {
  rpcUrl: string;
  chainId: number;
  networkName: string;
  nativeSymbol: string;
  funderAddress: `0x${string}`;
  assetMode?: AssetMode;
  l1DataFeeBufferWei?: string;
}

export interface ExecuteItemInput {
  index: number;
  derivationPath: string;
  address: `0x${string}`;
  initialStatus: SweepItemStatus;
  sweepableAmountRaw: string;
  gasDeficitWei: string;
  existingGasTxHash?: `0x${string}`;
  existingSweepTxHash?: `0x${string}`;
}

export interface ExecuteRequestPayload {
  rpcUrl: string;
  chainId: number;
  networkName: string;
  nativeSymbol: string;
  assetMode: AssetMode;
  tokenAddress?: `0x${string}`;
  tokenDecimals: number;
  treasuryAddress: `0x${string}`;
  gasFunderMode: GasFunderMode;
  funderAddress: `0x${string}`;
  maxGweiCapWei: string;
  erc20GasLimit: string;
  nativeGasLimit: string;
  l1DataFeeBufferWei: string;
  items: ExecuteItemInput[];
}

export type WorkerRequest =
  | { id: string; type: 'SCAN'; payload: ScanRequestPayload }
  | { id: string; type: 'CHECK_FUNDER'; payload: CheckFunderRequestPayload }
  | { id: string; type: 'EXECUTE'; payload: ExecuteRequestPayload }
  | { id: string; type: 'PAUSE' }
  | { id: string; type: 'CANCEL' }
  | { id: string; type: 'WIPE' };

export interface ScanCompleteData {
  verifiedChainId: number;
  funderAddress: `0x${string}`;
  funderBalanceWei: string;
  maxFeePerGasWei: string;
  maxPriorityFeePerGasWei: string;
  l1DataFeeBufferWei: string;
  usedMulticall3: boolean;
  liveNativeUsdPrice?: number;
  nativeUsdPriceSource: 'chainlink' | 'fallback';
  detectedTokenDecimals?: number;
  detectedTokenSymbol?: string;
  accounts: SerializedRawAccount[];
}

export interface CheckFunderCompleteData {
  verifiedChainId: number;
  funderAddress: `0x${string}`;
  funderBalanceWei: string;
  maxFeePerGasWei: string;
  maxPriorityFeePerGasWei: string;
  l1DataFeeBufferWei: string;
}

export interface ExecuteItemUpdateData {
  index: number;
  address: `0x${string}`;
  status: SweepItemStatus;
  amountRaw: string;
  gasTopUpRaw: string;
  gasTxHash?: `0x${string}`;
  sweepTxHash?: `0x${string}`;
  lastError?: string;
  updatedAt: string;
}

export type WorkerErrorCode =
  | 'CHAIN_ID_MISMATCH'
  | 'GAS_PRICE_EXCEEDS_CAP'
  | 'INVALID_SESSION'
  | 'RPC_ERROR'
  | 'CANCELLED'
  | 'UNKNOWN';

export type WorkerResponse =
  | {
      id: string;
      type: 'SCAN_PROGRESS';
      payload: { completed: number; total: number; stage: 'deriving' | 'verifying_chain' | 'scanning' };
    }
  | { id: string; type: 'SCAN_COMPLETE'; payload: ScanCompleteData }
  | { id: string; type: 'CHECK_FUNDER_COMPLETE'; payload: CheckFunderCompleteData }
  | { id: string; type: 'EXECUTE_ITEM_UPDATE'; payload: ExecuteItemUpdateData }
  | {
      id: string;
      type: 'EXECUTE_COMPLETE';
      payload: { paused: boolean; completedCount: number; failedCount: number };
    }
  | { id: string; type: 'WIPED'; payload: { zeroedBuffers: number } }
  | {
      id: string;
      type: 'ERROR';
      payload: {
        code: WorkerErrorCode;
        message: string;
        expectedChainId?: number;
        actualChainId?: number;
      };
    };
