import {
  DEFAULT_CUSTOM_ERC20_GAS_LIMIT,
  DEFAULT_CUSTOM_NATIVE_GAS_LIMIT,
  findNetworkPresetByChainId,
  NETWORK_PRESETS,
  type NetworkEnvironment,
  type NetworkPresetId,
  type TokenPresetId,
} from '@/crypto/networks';
import type { AssetMode, GasFunderMode } from '@/crypto/sweep-math';
import type { BatchCheckpoint } from '@/schemas/sweeper.schema';

export type WizardStep = 1 | 2 | 3 | 4;

export interface WizardFormState {
  networkEnv: NetworkEnvironment;
  networkPreset: NetworkPresetId;
  rpcUrl: string;
  chainId: number;
  networkName: string;
  nativeSymbol: string;
  explorerUrl: string;
  useMulticall3: boolean;
  l1DataFeeBufferWei: bigint;
  erc20GasLimit: bigint;
  nativeGasLimit: bigint;

  tokenPreset: TokenPresetId;
  tokenAddress: string;
  tokenSymbol: string;
  tokenDecimals: number;
  tokenUsdPrice: number;
  nativeUsdPrice: number;

  mnemonic: string;
  startIndex: number;
  endIndex: number;
  gasFunderMode: GasFunderMode;
  gasFunderPrivateKey: string;
  treasuryAddress: string;

  minSweepUsd: number;
  maxGwei: number;
  maxGasRatioPercent: number;
}

const DEFAULT_NETWORK = NETWORK_PRESETS.bsc;
const DEFAULT_TOKEN = DEFAULT_NETWORK.tokens.usdt!;

export const INITIAL_WIZARD_STATE: WizardFormState = {
  networkEnv: 'mainnet',
  networkPreset: 'bsc',
  rpcUrl: DEFAULT_NETWORK.defaultRpcUrl,
  chainId: DEFAULT_NETWORK.chainId,
  networkName: DEFAULT_NETWORK.name,
  nativeSymbol: DEFAULT_NETWORK.nativeSymbol,
  explorerUrl: DEFAULT_NETWORK.explorerUrl,
  useMulticall3: true,
  l1DataFeeBufferWei: DEFAULT_NETWORK.l1DataFeeBufferWei,
  erc20GasLimit: DEFAULT_NETWORK.defaultErc20GasLimit,
  nativeGasLimit: DEFAULT_NETWORK.nativeTransferGasLimit,

  tokenPreset: 'usdt',
  tokenAddress: DEFAULT_TOKEN.address,
  tokenSymbol: DEFAULT_TOKEN.symbol,
  tokenDecimals: DEFAULT_TOKEN.decimals,
  tokenUsdPrice: DEFAULT_TOKEN.defaultUsdPrice,
  nativeUsdPrice: DEFAULT_NETWORK.defaultNativeUsdPrice,

  mnemonic: '',
  startIndex: 0,
  endIndex: 14,
  gasFunderMode: 'index0',
  gasFunderPrivateKey: '',
  treasuryAddress: '',

  minSweepUsd: 5,
  maxGwei: DEFAULT_NETWORK.defaultMaxGwei,
  maxGasRatioPercent: 5,
};

export function getAssetMode(tokenPreset: TokenPresetId): AssetMode {
  return tokenPreset === 'native' ? 'native' : 'erc20';
}

export function applyNetworkEnvironment(
  prev: WizardFormState,
  env: NetworkEnvironment,
): WizardFormState {
  if (env === prev.networkEnv) {
    return prev;
  }
  if (env === 'testnet') {
    const baseState = applyNetworkPreset(
      { ...prev, networkEnv: 'testnet', tokenPreset: 'native', minSweepUsd: 0 },
      'baseSepolia',
    );
    return {
      ...baseState,
      networkEnv: 'testnet',
      minSweepUsd: 0,
    };
  }
  const baseState = applyNetworkPreset(
    { ...prev, networkEnv: 'mainnet', tokenPreset: 'usdt', minSweepUsd: 5 },
    'bsc',
  );
  return {
    ...baseState,
    networkEnv: 'mainnet',
    minSweepUsd: 5,
  };
}

export function applyNetworkPreset(
  prev: WizardFormState,
  presetId: NetworkPresetId,
): WizardFormState {
  if (presetId === 'custom') {
    const isAlreadyCustom = prev.networkPreset === 'custom';
    const nextTokenPreset: TokenPresetId =
      prev.tokenPreset === 'native' ? 'native' : 'custom_erc20';
    return {
      ...prev,
      networkPreset: 'custom',
      networkName: isAlreadyCustom ? prev.networkName : 'Custom EVM',
      rpcUrl: isAlreadyCustom ? prev.rpcUrl : '',
      chainId: isAlreadyCustom ? prev.chainId : 1,
      nativeSymbol: isAlreadyCustom ? prev.nativeSymbol : 'ETH',
      explorerUrl: isAlreadyCustom ? prev.explorerUrl : '',
      l1DataFeeBufferWei: 0n,
      erc20GasLimit: DEFAULT_CUSTOM_ERC20_GAS_LIMIT,
      nativeGasLimit: DEFAULT_CUSTOM_NATIVE_GAS_LIMIT,
      nativeUsdPrice: isAlreadyCustom ? prev.nativeUsdPrice : 0,
      tokenPreset: nextTokenPreset,
      tokenAddress:
        nextTokenPreset === 'native'
          ? ''
          : isAlreadyCustom
            ? prev.tokenAddress
            : '',
      tokenSymbol:
        nextTokenPreset === 'native'
          ? isAlreadyCustom
            ? prev.nativeSymbol
            : 'ETH'
          : isAlreadyCustom
            ? prev.tokenSymbol
            : 'TOKEN',
      tokenDecimals: isAlreadyCustom ? prev.tokenDecimals : 18,
      tokenUsdPrice: isAlreadyCustom ? prev.tokenUsdPrice : 0,
    };
  }

  const net = NETWORK_PRESETS[presetId];
  const hasStablePresets = Boolean(net.tokens.usdt || net.tokens.usdc);

  let nextTokenPreset: TokenPresetId = prev.tokenPreset;
  if (!hasStablePresets && (nextTokenPreset === 'usdt' || nextTokenPreset === 'usdc')) {
    nextTokenPreset = 'native';
  }

  if (nextTokenPreset === 'usdt' || nextTokenPreset === 'usdc') {
    const tok = net.tokens[nextTokenPreset];
    if (tok) {
      return {
        ...prev,
        networkEnv: net.environment,
        networkPreset: presetId,
        rpcUrl: net.defaultRpcUrl,
        chainId: net.chainId,
        networkName: net.name,
        nativeSymbol: net.nativeSymbol,
        explorerUrl: net.explorerUrl,
        useMulticall3: true,
        l1DataFeeBufferWei: net.l1DataFeeBufferWei,
        erc20GasLimit: net.defaultErc20GasLimit,
        nativeGasLimit: net.nativeTransferGasLimit,
        nativeUsdPrice: net.defaultNativeUsdPrice,
        maxGwei: net.defaultMaxGwei,
        tokenPreset: nextTokenPreset,
        tokenAddress: tok.address,
        tokenSymbol: tok.symbol,
        tokenDecimals: tok.decimals,
        tokenUsdPrice: tok.defaultUsdPrice,
      };
    }
    nextTokenPreset = 'native';
  }

  return {
    ...prev,
    networkEnv: net.environment,
    networkPreset: presetId,
    rpcUrl: net.defaultRpcUrl,
    chainId: net.chainId,
    networkName: net.name,
    nativeSymbol: net.nativeSymbol,
    explorerUrl: net.explorerUrl,
    useMulticall3: true,
    l1DataFeeBufferWei: net.l1DataFeeBufferWei,
    erc20GasLimit: net.defaultErc20GasLimit,
    nativeGasLimit: net.nativeTransferGasLimit,
    nativeUsdPrice: net.defaultNativeUsdPrice,
    maxGwei: net.defaultMaxGwei,
    tokenPreset: nextTokenPreset,
    tokenAddress: nextTokenPreset === 'native' ? '' : prev.tokenAddress,
    tokenSymbol: nextTokenPreset === 'native' ? net.nativeSymbol : prev.tokenSymbol,
    tokenDecimals: nextTokenPreset === 'native' ? 18 : prev.tokenDecimals,
    tokenUsdPrice:
      nextTokenPreset === 'native'
        ? net.defaultNativeUsdPrice
        : net.isTestnet
          ? 0
          : prev.tokenUsdPrice,
  };
}

export function applyTokenPreset(
  prev: WizardFormState,
  tokenPreset: TokenPresetId,
): WizardFormState {
  if (tokenPreset === 'native') {
    return {
      ...prev,
      tokenPreset: 'native',
      tokenAddress: '',
      tokenSymbol: prev.nativeSymbol,
      tokenDecimals: 18,
      tokenUsdPrice: prev.nativeUsdPrice,
    };
  }

  if (tokenPreset === 'custom_erc20') {
    const isAlreadyCustomToken = prev.tokenPreset === 'custom_erc20';
    return {
      ...prev,
      tokenPreset: 'custom_erc20',
      tokenAddress: isAlreadyCustomToken ? prev.tokenAddress : '',
      tokenSymbol: isAlreadyCustomToken ? prev.tokenSymbol : 'ERC20',
      tokenDecimals: isAlreadyCustomToken ? prev.tokenDecimals : 18,
      tokenUsdPrice: prev.networkEnv === 'testnet' || prev.networkPreset === 'custom' ? 0 : 1,
    };
  }

  if (prev.networkPreset !== 'custom') {
    const tok = NETWORK_PRESETS[prev.networkPreset].tokens[tokenPreset];
    if (tok) {
      return {
        ...prev,
        tokenPreset,
        tokenAddress: tok.address,
        tokenSymbol: tok.symbol,
        tokenDecimals: tok.decimals,
        tokenUsdPrice: tok.defaultUsdPrice,
      };
    }
  }

  return {
    ...prev,
    tokenPreset: 'custom_erc20',
  };
}

/**
 * Restores network, asset, treasury, and gas-funder settings from a saved/imported checkpoint
 * so Step 4 never silently skips prior progress due to a mismatched chain or asset.
 */
export function applyCheckpointToForm(
  prev: WizardFormState,
  cp: BatchCheckpoint,
): WizardFormState {
  const matchedPreset = findNetworkPresetByChainId(cp.chainId);

  let next: WizardFormState;
  if (matchedPreset) {
    next = applyNetworkPreset(
      { ...prev, networkEnv: matchedPreset.environment },
      matchedPreset.id,
    );
  } else {
    next = {
      ...prev,
      networkEnv: cp.networkEnv,
      networkPreset: 'custom',
      chainId: cp.chainId,
      networkName: cp.networkName,
      rpcUrl: prev.chainId === cp.chainId ? prev.rpcUrl : '',
      explorerUrl: prev.chainId === cp.chainId ? prev.explorerUrl : '',
      l1DataFeeBufferWei: 0n,
      erc20GasLimit: DEFAULT_CUSTOM_ERC20_GAS_LIMIT,
      nativeGasLimit: DEFAULT_CUSTOM_NATIVE_GAS_LIMIT,
      nativeUsdPrice: 0,
    };
  }

  if (cp.assetMode === 'native') {
    next = applyTokenPreset(next, 'native');
  } else {
    const lowerToken = cp.tokenAddress?.toLowerCase();
    const matchedUsdt = matchedPreset?.tokens.usdt;
    const matchedUsdc = matchedPreset?.tokens.usdc;
    if (matchedUsdt && lowerToken && matchedUsdt.address.toLowerCase() === lowerToken) {
      next = applyTokenPreset(next, 'usdt');
    } else if (matchedUsdc && lowerToken && matchedUsdc.address.toLowerCase() === lowerToken) {
      next = applyTokenPreset(next, 'usdc');
    } else {
      next = {
        ...next,
        tokenPreset: 'custom_erc20',
        tokenAddress: cp.tokenAddress ?? '',
        tokenSymbol: cp.tokenSymbol,
        tokenDecimals: cp.tokenDecimals,
      };
    }
  }

  return {
    ...next,
    networkEnv: cp.networkEnv,
    treasuryAddress: cp.treasuryAddress,
    gasFunderMode: cp.gasFunderMode,
    minSweepUsd: cp.networkEnv === 'testnet' ? 0 : next.minSweepUsd,
  };
}

export function doesFormMatchCheckpoint(
  form: WizardFormState,
  cp: BatchCheckpoint,
): boolean {
  if (form.chainId !== cp.chainId) return false;
  if (getAssetMode(form.tokenPreset) !== cp.assetMode) return false;
  if (form.gasFunderMode !== cp.gasFunderMode) return false;
  if (form.treasuryAddress.trim().toLowerCase() !== cp.treasuryAddress.toLowerCase()) {
    return false;
  }
  if (cp.assetMode === 'erc20') {
    if ((form.tokenAddress.trim().toLowerCase() || '') !== (cp.tokenAddress?.toLowerCase() || '')) {
      return false;
    }
  }
  return true;
}
