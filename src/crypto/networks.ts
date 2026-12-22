import type { Address } from 'viem';

export const MULTICALL3_ADDRESS: Address = '0xcA11bde05977b3631167028862bE2a173976CA11';

export type NetworkEnvironment = 'mainnet' | 'testnet';

export type NetworkPresetId =
  | 'bsc'
  | 'base'
  | 'arbitrum'
  | 'baseSepolia'
  | 'bscTestnet'
  | 'custom';

export type TokenPresetId = 'usdt' | 'usdc' | 'native' | 'custom_erc20';

export interface TokenPreset {
  id: 'usdt' | 'usdc';
  symbol: string;
  name: string;
  address: Address;
  decimals: number;
  defaultUsdPrice: number;
}

export interface ChainlinkUsdFeedConfig {
  address: Address;
  decimals: number;
  pair: string;
}

export interface NetworkPreset {
  id: Exclude<NetworkPresetId, 'custom'>;
  environment: NetworkEnvironment;
  isTestnet: boolean;
  name: string;
  shortName: string;
  chainId: number;
  nativeSymbol: string;
  nativeDecimals: number;
  defaultNativeUsdPrice: number;
  defaultRpcUrl: string;
  explorerUrl: string;
  multicall3Address: Address;
  /** Conservative L1 calldata posting buffer in Wei (non-zero for OP-Stack & Arbitrum Nitro L2s). */
  l1DataFeeBufferWei: bigint;
  /** Conservative ERC-20 transfer gas limit fallback when estimation is unavailable. */
  defaultErc20GasLimit: bigint;
  /** Standard native transfer gas limit. */
  nativeTransferGasLimit: bigint;
  /** Default MAX_GWEI safety ceiling for the network. */
  defaultMaxGwei: number;
  /** Verified on-chain Chainlink AggregatorV3 native/USD price feed (Mainnet presets only). */
  chainlinkNativeUsdFeed?: ChainlinkUsdFeedConfig;
  /** Official preset stablecoins (omitted on Testnet presets — never hardcode unofficial testnet tokens). */
  tokens: Partial<Record<'usdt' | 'usdc', TokenPreset>>;
}

export const NETWORK_PRESETS: Record<Exclude<NetworkPresetId, 'custom'>, NetworkPreset> = {
  bsc: {
    id: 'bsc',
    environment: 'mainnet',
    isTestnet: false,
    name: 'BNB Smart Chain',
    shortName: 'BSC',
    chainId: 56,
    nativeSymbol: 'BNB',
    nativeDecimals: 18,
    defaultNativeUsdPrice: 600,
    defaultRpcUrl: 'https://bsc-dataseed.binance.org',
    explorerUrl: 'https://bscscan.com',
    multicall3Address: MULTICALL3_ADDRESS,
    l1DataFeeBufferWei: 0n,
    defaultErc20GasLimit: 65_000n,
    nativeTransferGasLimit: 21_000n,
    defaultMaxGwei: 10,
    chainlinkNativeUsdFeed: {
      address: '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE',
      decimals: 8,
      pair: 'BNB/USD',
    },
    tokens: {
      usdt: {
        id: 'usdt',
        symbol: 'USDT',
        name: 'Binance-Peg BSC-USD (USDT)',
        address: '0x55d398326f99059fF775485246999027B3197955',
        decimals: 18,
        defaultUsdPrice: 1,
      },
      usdc: {
        id: 'usdc',
        symbol: 'USDC',
        name: 'Binance-Peg USD Coin',
        address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
        decimals: 18,
        defaultUsdPrice: 1,
      },
    },
  },
  base: {
    id: 'base',
    environment: 'mainnet',
    isTestnet: false,
    name: 'Base Mainnet',
    shortName: 'Base',
    chainId: 8453,
    nativeSymbol: 'ETH',
    nativeDecimals: 18,
    defaultNativeUsdPrice: 3200,
    defaultRpcUrl: 'https://mainnet.base.org',
    explorerUrl: 'https://basescan.org',
    multicall3Address: MULTICALL3_ADDRESS,
    // Conservative OP-Stack L1 data fee safety buffer (~0.000015 ETH)
    l1DataFeeBufferWei: 15_000_000_000_000n,
    defaultErc20GasLimit: 65_000n,
    nativeTransferGasLimit: 21_000n,
    defaultMaxGwei: 5,
    chainlinkNativeUsdFeed: {
      address: '0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70',
      decimals: 8,
      pair: 'ETH/USD',
    },
    tokens: {
      usdt: {
        id: 'usdt',
        symbol: 'USDT',
        name: 'Bridged Tether USD',
        address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2',
        decimals: 6,
        defaultUsdPrice: 1,
      },
      usdc: {
        id: 'usdc',
        symbol: 'USDC',
        name: 'Native USD Coin',
        address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        decimals: 6,
        defaultUsdPrice: 1,
      },
    },
  },
  arbitrum: {
    id: 'arbitrum',
    environment: 'mainnet',
    isTestnet: false,
    name: 'Arbitrum One',
    shortName: 'Arbitrum',
    chainId: 42161,
    nativeSymbol: 'ETH',
    nativeDecimals: 18,
    defaultNativeUsdPrice: 3200,
    defaultRpcUrl: 'https://arb1.arbitrum.io/rpc',
    explorerUrl: 'https://arbiscan.io',
    multicall3Address: MULTICALL3_ADDRESS,
    // Conservative Arbitrum Nitro L1 calldata safety buffer (~0.000025 ETH)
    l1DataFeeBufferWei: 25_000_000_000_000n,
    defaultErc20GasLimit: 120_000n,
    nativeTransferGasLimit: 45_000n,
    defaultMaxGwei: 5,
    chainlinkNativeUsdFeed: {
      address: '0x639Fe6ab55C921f74e7fac1ee960C0B6293ba612',
      decimals: 8,
      pair: 'ETH/USD',
    },
    tokens: {
      usdt: {
        id: 'usdt',
        symbol: 'USDT',
        name: 'Tether USD (Arbitrum)',
        address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
        decimals: 6,
        defaultUsdPrice: 1,
      },
      usdc: {
        id: 'usdc',
        symbol: 'USDC',
        name: 'Native USD Coin',
        address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        decimals: 6,
        defaultUsdPrice: 1,
      },
    },
  },
  baseSepolia: {
    id: 'baseSepolia',
    environment: 'testnet',
    isTestnet: true,
    name: 'Base Sepolia',
    shortName: 'Base Sepolia',
    chainId: 84532,
    nativeSymbol: 'ETH',
    nativeDecimals: 18,
    defaultNativeUsdPrice: 0,
    defaultRpcUrl: 'https://sepolia.base.org',
    explorerUrl: 'https://sepolia.basescan.org',
    multicall3Address: MULTICALL3_ADDRESS,
    // Conservative OP-Stack L1 data fee fallback (overridden live via GasPriceOracle on chain 84532)
    l1DataFeeBufferWei: 15_000_000_000_000n,
    defaultErc20GasLimit: 65_000n,
    nativeTransferGasLimit: 21_000n,
    defaultMaxGwei: 5,
    tokens: {},
  },
  bscTestnet: {
    id: 'bscTestnet',
    environment: 'testnet',
    isTestnet: true,
    name: 'BSC Testnet',
    shortName: 'BSC Testnet',
    chainId: 97,
    nativeSymbol: 'tBNB',
    nativeDecimals: 18,
    defaultNativeUsdPrice: 0,
    defaultRpcUrl: 'https://bsc-testnet-dataseed.bnbchain.org',
    explorerUrl: 'https://testnet.bscscan.com',
    multicall3Address: MULTICALL3_ADDRESS,
    l1DataFeeBufferWei: 0n,
    defaultErc20GasLimit: 65_000n,
    nativeTransferGasLimit: 21_000n,
    defaultMaxGwei: 20,
    tokens: {},
  },
};

export const MAINNET_PRESET_LIST: NetworkPreset[] = [
  NETWORK_PRESETS.bsc,
  NETWORK_PRESETS.base,
  NETWORK_PRESETS.arbitrum,
];

export const TESTNET_PRESET_LIST: NetworkPreset[] = [
  NETWORK_PRESETS.baseSepolia,
  NETWORK_PRESETS.bscTestnet,
];

export const NETWORK_PRESET_LIST: NetworkPreset[] = [
  ...MAINNET_PRESET_LIST,
  ...TESTNET_PRESET_LIST,
];

export function findNetworkPresetByChainId(chainId: number): NetworkPreset | null {
  return NETWORK_PRESET_LIST.find((preset) => preset.chainId === chainId) ?? null;
}

export const DEFAULT_CUSTOM_ERC20_GAS_LIMIT = 75_000n;
export const DEFAULT_CUSTOM_NATIVE_GAS_LIMIT = 21_000n;
export const MAX_SCAN_ADDRESSES = 200;
export const MULTICALL_CHUNK_SIZE = 25;
export const MULTICALL_MAX_CONCURRENCY = 2;
export const FALLBACK_SCAN_CONCURRENCY = 2;
