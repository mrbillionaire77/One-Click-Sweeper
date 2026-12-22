/**
 * Static educational fixtures for the isolated #/docs Beginner's Guide.
 * Zero coupling to src/crypto/ or any real cryptographic wallet/RPC code.
 */

export interface DemoDerivedAddress {
  index: number;
  path: string;
  address: string;
  roleEn: string;
  roleAr: string;
  usdtBalance: number;
  nativeGas: number;
}

export const DEMO_DERIVED_ADDRESSES: DemoDerivedAddress[] = [
  {
    index: 0,
    path: "m/44'/60'/0'/0/0",
    address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    roleEn: 'Index 0 Gas Funder (Protected)',
    roleAr: 'مموّل الغاز #0 (محمي)',
    usdtBalance: 42.5,
    nativeGas: 0.45,
  },
  {
    index: 1,
    path: "m/44'/60'/0'/0/1",
    address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
    roleEn: 'Invoice #1041 Deposit',
    roleAr: 'إيداع فاتورة #1041',
    usdtBalance: 240.0,
    nativeGas: 0.0,
  },
  {
    index: 2,
    path: "m/44'/60'/0'/0/2",
    address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
    roleEn: 'Invoice #1042 Deposit (Already Gas-Ready)',
    roleAr: 'إيداع فاتورة #1042 (يملك غازاً مسبقاً)',
    usdtBalance: 88.25,
    nativeGas: 0.004,
  },
  {
    index: 3,
    path: "m/44'/60'/0'/0/3",
    address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
    roleEn: 'Invoice #1043 Dust Remainder',
    roleAr: 'بقايا غبار فاتورة #1043',
    usdtBalance: 1.85,
    nativeGas: 0.0,
  },
  {
    index: 4,
    path: "m/44'/60'/0'/0/4",
    address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
    roleEn: 'Invoice #1044 Deposit',
    roleAr: 'إيداع فاتورة #1044',
    usdtBalance: 14.5,
    nativeGas: 0.0,
  },
];

export interface DemoChainGasModel {
  id: 'bsc' | 'base' | 'arbitrum';
  name: string;
  symbol: string;
  nativeUsd: number;
  requiredGasNative: number;
  l1BufferNoteEn: string;
  l1BufferNoteAr: string;
}

export const DEMO_GAS_MODELS: DemoChainGasModel[] = [
  {
    id: 'bsc',
    name: 'BNB Smart Chain',
    symbol: 'BNB',
    nativeUsd: 600,
    requiredGasNative: 0.000072,
    l1BufferNoteEn: 'L1 chain — no Ethereum L1 calldata fee required.',
    l1BufferNoteAr: 'شبكة طبقة أولى — لا تحتاج هامش رسوم بيانات Ethereum L1.',
  },
  {
    id: 'base',
    name: 'Base Mainnet',
    symbol: 'ETH',
    nativeUsd: 3200,
    requiredGasNative: 0.000024,
    l1BufferNoteEn: 'OP-Stack L2 — includes conservative L1 calldata posting buffer.',
    l1BufferNoteAr: 'طبقة ثانية OP-Stack — يشمل هامش أمان لرسوم نشر البيانات على L1.',
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum One',
    symbol: 'ETH',
    nativeUsd: 3200,
    requiredGasNative: 0.000039,
    l1BufferNoteEn: 'Nitro L2 — includes conservative L1 data buffer for reliable sweeps.',
    l1BufferNoteAr: 'طبقة ثانية Nitro — يشمل هامش أمان لرسوم البيانات لضمان عدم فشل التحويل.',
  },
];

export const DEMO_STATE_STEPS = [
  {
    id: 'PENDING_GAS',
    enTitle: '1. PENDING_GAS — Exact Delta Queued',
    arTitle: '١. PENDING_GAS — تجهيز تمويل الغاز الدقيق',
    enDesc: 'Sub-address #1 holds 240 USDT and 0 BNB. Index 0 queues only the exact missing BNB top-up.',
    arDesc: 'العنوان #1 يحتوي على 240 USDT وصفر BNB. يجهّز الفهرس 0 مقدار النقص الدقيق فقط.',
    gasTx: undefined,
    sweepTx: undefined,
  },
  {
    id: 'GAS_SENT',
    enTitle: '2. GAS_SENT — Network Drops Here (Resumable!)',
    arTitle: '٢. GAS_SENT — انقطاع الشبكة هنا (قابل للاستئناف!)',
    enDesc: 'Gas top-up tx is confirmed and saved to localStorage/JSON (zero secrets). When you reconnect and resume, the sweeper checks this receipt and skips re-funding.',
    arDesc: 'تم حفظ معرف معاملة الغاز محلياً (بدون أسرار). عند إعادة الاتصال والاستئناف، يتحقق النظام من الإيصال ويتخطى إعادة التمويل.',
    gasTx: '0x94a7c82b...4e10f9a2',
    sweepTx: undefined,
  },
  {
    id: 'SWEEP_SENT',
    enTitle: '3. SWEEP_SENT — ERC-20 Transfer Signed Locally',
    arTitle: '٣. SWEEP_SENT — توقيع تحويل ERC-20 محلياً',
    enDesc: 'Worker derives index 1 key on demand, signs EIP-155 transfer to Cold Treasury, broadcasts raw tx, and immediately zeroes key bytes via fill(0).',
    arDesc: 'يشتق الـ Worker مفتاح الفهرس 1 مؤقتاً، يوقّع التحويل للخزينة الباردة، يبث المعاملة، ويصفّر البايتات فوراً عبر fill(0).',
    gasTx: '0x94a7c82b...4e10f9a2',
    sweepTx: '0x21bc49f0...88d3e71b',
  },
  {
    id: 'DONE',
    enTitle: '4. DONE — Confirmed & Ready to Wipe RAM',
    arTitle: '٤. DONE — مكتمل وجاهز لمسح الذاكرة',
    enDesc: '240 USDT safely consolidated in Cold Treasury. Click Wipe Memory & Reset to zero the master seed buffer and terminate the Web Worker.',
    arDesc: 'وصلت 240 USDT بأمان للخزينة الباردة. اضغط مسح الذاكرة لتصفير البذرة الرئيسية وإنهاء الـ Worker.',
    gasTx: '0x94a7c82b...4e10f9a2',
    sweepTx: '0x21bc49f0...88d3e71b',
  },
] as const;
