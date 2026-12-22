import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileUp,
  FlaskConical,
  Globe,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/ui/button';
import { HelpTooltip } from '@/components/ui/HelpTooltip';
import { NumericInput } from '@/components/ui/NumericInput';
import {
  MAINNET_PRESET_LIST,
  NETWORK_PRESETS,
  TESTNET_PRESET_LIST,
  type NetworkEnvironment,
  type NetworkPresetId,
  type TokenPresetId,
} from '@/crypto/networks';
import { useI18n } from '@/i18n';
import { parseImportedBatchJson } from '@/lib/batch-storage';
import { cn, truncateAddress } from '@/lib/utils';
import type { BatchCheckpoint } from '@/schemas/sweeper.schema';
import {
  applyCheckpointToForm,
  applyNetworkPreset,
  applyTokenPreset,
  doesFormMatchCheckpoint,
  type WizardFormState,
} from './types';

interface Step1SetupProps {
  form: WizardFormState;
  fieldErrors: Record<string, string>;
  workerError: {
    code: string;
    message: string;
    expectedChainId?: number;
    actualChainId?: number;
  } | null;
  isScanning: boolean;
  hasLoadedSecrets: boolean;
  hasLoadedCustomFunderKey: boolean;
  isWiped: boolean;
  savedCheckpoint: BatchCheckpoint | null;
  attachedCheckpoint: BatchCheckpoint | null;
  onUpdateForm: (updater: (prev: WizardFormState) => WizardFormState) => void;
  onEnvironmentChange: (env: NetworkEnvironment) => void;
  onAttachCheckpoint: (cp: BatchCheckpoint | null) => void;
  onDismissSavedCheckpoint: () => void;
  onClearWalletSession: () => void;
  onSecretClipboardTouch: () => void;
  onStartScan: () => void;
}

export function Step1Setup({
  form,
  fieldErrors,
  workerError,
  isScanning,
  hasLoadedSecrets,
  hasLoadedCustomFunderKey,
  isWiped,
  savedCheckpoint,
  attachedCheckpoint,
  onUpdateForm,
  onEnvironmentChange,
  onAttachCheckpoint,
  onDismissSavedCheckpoint,
  onClearWalletSession,
  onSecretClipboardTouch,
  onStartScan,
}: Step1SetupProps) {
  const { t } = useI18n();
  const [showMnemonic, setShowMnemonic] = useState(false);
  const [showFunderKey, setShowFunderKey] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isWorkerSessionActive = hasLoadedSecrets && !isWiped;
  const visiblePresets =
    form.networkEnv === 'testnet' ? TESTNET_PRESET_LIST : MAINNET_PRESET_LIST;
  const currentNetPreset =
    form.networkPreset !== 'custom' ? NETWORK_PRESETS[form.networkPreset] : null;
  const hasStablePresets = Boolean(
    currentNetPreset?.tokens.usdt || currentNetPreset?.tokens.usdc,
  );
  const checkpointMatchesForm = attachedCheckpoint
    ? doesFormMatchCheckpoint(form, attachedCheckpoint)
    : true;

  const handleSelectNetwork = (preset: NetworkPresetId) => {
    onUpdateForm((prev) => applyNetworkPreset(prev, preset));
  };

  const handleSelectToken = (preset: TokenPresetId) => {
    onUpdateForm((prev) => applyTokenPreset(prev, preset));
  };

  const handleAttachSavedCheckpoint = (cp: BatchCheckpoint) => {
    onAttachCheckpoint(cp);
    onUpdateForm((prev) => applyCheckpointToForm(prev, cp));
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedBatchJson(text);
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }
      handleAttachSavedCheckpoint(parsed.checkpoint);
    } catch {
      setImportError('Unable to read selected JSON file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';

  return (
    <section aria-labelledby="step1-heading" className="space-y-8">
      <div>
        <h1
          id="step1-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]"
        >
          {t.step1.title}
        </h1>
        <p className="mt-2 text-sm sm:text-base leading-relaxed text-[var(--muted-foreground)] max-w-2xl">
          {t.step1.subtitle}
        </p>
      </div>

      {/* Saved Batch Recovery Notice */}
      {savedCheckpoint && !attachedCheckpoint && (
        <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
                <RotateCcw className="h-4 w-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>{t.step1.resumeBannerTitle}</span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {t.step1.resumeBannerDesc}{' '}
                <span className="bidi-ltr font-mono text-[var(--foreground)]">
                  ({savedCheckpoint.networkName} · {savedCheckpoint.items.length} addr ·{' '}
                  {truncateAddress(savedCheckpoint.treasuryAddress)})
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="primary"
                onClick={() => handleAttachSavedCheckpoint(savedCheckpoint)}
              >
                {t.step1.resumeLoadButton}
              </Button>
              <Button size="sm" variant="ghost" onClick={onDismissSavedCheckpoint}>
                {t.step1.resumeClearButton}
              </Button>
            </div>
          </div>
        </div>
      )}

      {attachedCheckpoint && checkpointMatchesForm && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--success)]/35 bg-[var(--success-subtle)] px-4 py-3 text-xs text-[var(--success)]"
        >
          <span>
            {t.step1.importSuccess}{' '}
            <span className="bidi-ltr font-mono font-semibold">
              #{attachedCheckpoint.batchId}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onAttachCheckpoint(null)}
            className="underline hover:opacity-80 cursor-pointer"
          >
            {t.step1.checkpointDetachButton}
          </button>
        </div>
      )}

      {attachedCheckpoint && !checkpointMatchesForm && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--warning)]/45 bg-[var(--warning-subtle)] px-4 py-3 text-xs text-[var(--warning)]"
        >
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.step1.checkpointMismatchWarning}</span>
          </span>
          <button
            type="button"
            onClick={() => onAttachCheckpoint(null)}
            className="underline font-medium hover:opacity-80 cursor-pointer shrink-0"
          >
            {t.step1.checkpointDetachButton}
          </button>
        </div>
      )}

      {/* Worker Error (including Live eth_chainId mismatch) */}
      {workerError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--destructive)]/40 bg-[var(--destructive-subtle)] p-4 text-sm text-[var(--destructive)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              {workerError.code === 'CHAIN_ID_MISMATCH' && (
                <p className="font-semibold">{t.guards.chainMismatchTitle}</p>
              )}
              <p className="bidi-ltr font-mono text-xs">{workerError.message}</p>
            </div>
          </div>
        </div>
      )}

      {/* Network Environment Switcher (Mainnet vs Testnet) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-[var(--foreground)]">
              {t.step1.environmentLabel}
            </span>
            <HelpTooltip
              content={t.tooltips.environment}
              label={t.step1.environmentLabel}
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              {t.step1.importJsonButton}
            </Button>
          </div>
        </div>

        {importError && (
          <p role="alert" className="text-xs text-[var(--destructive)]">
            {importError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onEnvironmentChange('mainnet')}
            className={cn(
              'flex flex-col items-start gap-1.5 rounded-xl border p-4 text-start transition-colors cursor-pointer',
              form.networkEnv === 'mainnet'
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]',
            )}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
              <Globe className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              {t.step1.mainnetTitle}
            </span>
            <span className="text-xs leading-relaxed text-[var(--muted-foreground)]">
              {t.step1.mainnetDesc}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onEnvironmentChange('testnet')}
            className={cn(
              'flex flex-col items-start gap-1.5 rounded-xl border p-4 text-start transition-colors cursor-pointer',
              form.networkEnv === 'testnet'
                ? 'border-[var(--warning)] bg-[var(--warning-subtle)]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]',
            )}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
              <FlaskConical className="h-4 w-4 text-[var(--warning)]" aria-hidden="true" />
              {t.step1.testnetTitle}
            </span>
            <span className="text-xs leading-relaxed text-[var(--muted-foreground)]">
              {t.step1.testnetDesc}
            </span>
          </button>
        </div>

        {form.networkEnv === 'testnet' && (
          <div className="rounded-lg border border-[var(--warning)]/35 bg-[var(--warning-subtle)] px-3.5 py-2.5 text-xs text-[var(--warning)]">
            {t.step1.testnetNotice}
          </div>
        )}
      </div>

      {/* 1. Network Selection */}
      <div className="space-y-4 border-t border-[var(--border)] pt-6">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            {t.step1.networkSection}
          </h2>
          <HelpTooltip
            content={t.tooltips.networkPreset}
            label={t.step1.networkSection}
          />
        </div>

        <div
          className={cn(
            'grid grid-cols-2 gap-2.5',
            visiblePresets.length >= 3 ? 'sm:grid-cols-4' : 'sm:grid-cols-3',
          )}
        >
          {visiblePresets.map((net) => {
            const active = form.networkPreset === net.id;
            return (
              <button
                key={net.id}
                type="button"
                onClick={() => handleSelectNetwork(net.id)}
                className={cn(
                  'min-h-[48px] rounded-lg border px-3 py-2.5 text-start transition-colors cursor-pointer',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                )}
              >
                <div className="text-sm font-semibold truncate">{net.shortName}</div>
                <div className="bidi-ltr font-mono text-xs text-[var(--muted-foreground)]">
                  ID {net.chainId} · {net.nativeSymbol}
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => handleSelectNetwork('custom')}
            className={cn(
              'min-h-[48px] rounded-lg border px-3 py-2.5 text-start transition-colors cursor-pointer',
              form.networkPreset === 'custom'
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
            )}
          >
            <div className="text-sm font-semibold truncate">{t.step1.customNetwork}</div>
            <div className="text-xs text-[var(--muted-foreground)]">HTTPS RPC</div>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-8 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor="rpc-url" className="block text-xs font-medium text-[var(--foreground)]">
                {t.step1.rpcUrlLabel}
              </label>
              <HelpTooltip content={t.tooltips.rpcUrl} label={t.step1.rpcUrlLabel} />
            </div>
            <input
              id="rpc-url"
              type="url"
              dir="ltr"
              value={form.rpcUrl}
              onChange={(e) => onUpdateForm((p) => ({ ...p, rpcUrl: e.target.value }))}
              placeholder="https://..."
              className={cn(inputClass, 'font-mono text-xs')}
            />
            <p className="text-xs text-[var(--muted-foreground)]">{t.step1.rpcUrlHint}</p>
            {fieldErrors.rpcUrl && (
              <p className="text-xs text-[var(--destructive)]">{fieldErrors.rpcUrl}</p>
            )}
          </div>

          <div className="sm:col-span-4 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor="chain-id" className="block text-xs font-medium text-[var(--foreground)]">
                {t.step1.chainIdLabel}
              </label>
              <HelpTooltip
                content={t.tooltips.chainId}
                label={t.step1.chainIdLabel}
                align="end"
              />
            </div>
            <NumericInput
              id="chain-id"
              integer
              min={1}
              max={2_147_483_647}
              fallbackValue={1}
              value={form.chainId}
              disabled={form.networkPreset !== 'custom'}
              onCommit={(val) => onUpdateForm((p) => ({ ...p, chainId: val }))}
              className={cn(inputClass, 'font-mono tabular-nums disabled:opacity-65')}
            />
            {fieldErrors.chainId && (
              <p className="text-xs text-[var(--destructive)]">{fieldErrors.chainId}</p>
            )}
          </div>
        </div>

        {form.networkPreset === 'custom' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="network-name"
                  className="block text-xs font-medium text-[var(--foreground)]"
                >
                  {t.step1.networkNameLabel}
                </label>
                <HelpTooltip
                  content={t.tooltips.networkName}
                  label={t.step1.networkNameLabel}
                />
              </div>
              <input
                id="network-name"
                type="text"
                value={form.networkName}
                onChange={(e) => onUpdateForm((p) => ({ ...p, networkName: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="native-symbol"
                  className="block text-xs font-medium text-[var(--foreground)]"
                >
                  {t.step1.nativeSymbolLabel}
                </label>
                <HelpTooltip
                  content={t.tooltips.nativeSymbol}
                  label={t.step1.nativeSymbolLabel}
                  align="end"
                />
              </div>
              <input
                id="native-symbol"
                type="text"
                dir="ltr"
                value={form.nativeSymbol}
                onChange={(e) =>
                  onUpdateForm((p) => ({
                    ...p,
                    nativeSymbol: e.target.value.toUpperCase(),
                    tokenSymbol:
                      p.tokenPreset === 'native'
                        ? e.target.value.toUpperCase()
                        : p.tokenSymbol,
                  }))
                }
                className={cn(inputClass, 'font-mono')}
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <label className="flex min-h-[40px] items-center gap-2.5 text-xs text-[var(--muted-foreground)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.useMulticall3}
              onChange={(e) => onUpdateForm((p) => ({ ...p, useMulticall3: e.target.checked }))}
              className="h-4 w-4 accent-[var(--accent)] rounded"
            />
            <span>{t.step1.useMulticall3Label}</span>
          </label>
          <HelpTooltip content={t.tooltips.multicall3} label={t.step1.useMulticall3Label} />
        </div>
      </div>

      {/* 2. Asset Selection */}
      <div className="space-y-4 border-t border-[var(--border)] pt-6">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            {t.step1.assetSection}
          </h2>
          <HelpTooltip content={t.tooltips.assetPreset} label={t.step1.assetSection} />
        </div>

        <div className="flex flex-wrap gap-2">
          {hasStablePresets && (
            <>
              {currentNetPreset?.tokens.usdt && (
                <button
                  type="button"
                  onClick={() => handleSelectToken('usdt')}
                  className={cn(
                    'min-h-[42px] rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                    form.tokenPreset === 'usdt'
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                  )}
                >
                  USDT
                </button>
              )}
              {currentNetPreset?.tokens.usdc && (
                <button
                  type="button"
                  onClick={() => handleSelectToken('usdc')}
                  className={cn(
                    'min-h-[42px] rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
                    form.tokenPreset === 'usdc'
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                  )}
                >
                  USDC
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => handleSelectToken('native')}
            className={cn(
              'min-h-[42px] rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
              form.tokenPreset === 'native'
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            )}
          >
            {t.step1.nativeAssetOption} ({form.nativeSymbol})
          </button>

          <button
            type="button"
            onClick={() => handleSelectToken('custom_erc20')}
            className={cn(
              'min-h-[42px] rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
              form.tokenPreset === 'custom_erc20'
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--foreground)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            )}
          >
            {t.step1.customErc20Option}
          </button>
        </div>

        {form.tokenPreset !== 'native' && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-7 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="token-address"
                    className="block text-xs font-medium text-[var(--foreground)]"
                  >
                    {t.step1.tokenAddressLabel}
                  </label>
                  <HelpTooltip
                    content={t.tooltips.tokenAddress}
                    label={t.step1.tokenAddressLabel}
                  />
                </div>
                <input
                  id="token-address"
                  type="text"
                  dir="ltr"
                  value={form.tokenAddress}
                  disabled={form.tokenPreset !== 'custom_erc20'}
                  onChange={(e) => onUpdateForm((p) => ({ ...p, tokenAddress: e.target.value }))}
                  placeholder="0x..."
                  className={cn(inputClass, 'font-mono text-xs disabled:opacity-75')}
                />
                {fieldErrors.tokenAddress && (
                  <p className="text-xs text-[var(--destructive)]">{fieldErrors.tokenAddress}</p>
                )}
              </div>

              <div className="sm:col-span-3 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="token-symbol"
                    className="block text-xs font-medium text-[var(--foreground)]"
                  >
                    {t.step1.tokenSymbolLabel}
                  </label>
                  <HelpTooltip
                    content={t.tooltips.tokenSymbol}
                    label={t.step1.tokenSymbolLabel}
                  />
                </div>
                <input
                  id="token-symbol"
                  type="text"
                  dir="ltr"
                  value={form.tokenSymbol}
                  disabled={form.tokenPreset !== 'custom_erc20'}
                  onChange={(e) =>
                    onUpdateForm((p) => ({ ...p, tokenSymbol: e.target.value.toUpperCase() }))
                  }
                  className={cn(inputClass, 'font-mono disabled:opacity-75')}
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="token-decimals"
                    className="block text-xs font-medium text-[var(--foreground)]"
                  >
                    {t.step1.tokenDecimalsLabel}
                  </label>
                  <HelpTooltip
                    content={t.tooltips.tokenDecimals}
                    label={t.step1.tokenDecimalsLabel}
                    align="end"
                  />
                </div>
                <NumericInput
                  id="token-decimals"
                  integer
                  min={0}
                  max={18}
                  fallbackValue={18}
                  value={form.tokenDecimals}
                  disabled={form.tokenPreset !== 'custom_erc20'}
                  onCommit={(val) => onUpdateForm((p) => ({ ...p, tokenDecimals: val }))}
                  className={cn(inputClass, 'font-mono tabular-nums disabled:opacity-75')}
                />
              </div>
            </div>

            {form.tokenPreset === 'custom_erc20' && (
              <p className="text-xs text-[var(--muted-foreground)]">
                {t.step1.customErc20DecimalsHint}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 3. Receiving HD Wallet & Treasury */}
      <div className="space-y-4 border-t border-[var(--border)] pt-6">
        <h2 className="text-base font-semibold text-[var(--foreground)]">
          {t.step1.walletSection}
        </h2>

        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-subtle)] p-3.5 text-xs leading-relaxed text-[var(--warning)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{t.step1.walletSeparationWarning}</p>
        </div>

        {isWorkerSessionActive ? (
          <div className="rounded-xl border border-[var(--success)]/40 bg-[var(--success-subtle)] p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 text-[var(--success)] shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[var(--success)]">
                  {t.step1.workerSessionActiveTitle}
                </p>
                <p className="text-xs leading-relaxed text-[var(--foreground)]/90">
                  {t.step1.workerSessionActiveDesc}
                </p>
              </div>
            </div>
            <div>
              <Button size="sm" variant="outline" onClick={onClearWalletSession}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.step1.workerSessionClearButton}</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="mnemonic-input"
                  className="block text-xs font-medium text-[var(--foreground)]"
                >
                  {t.step1.mnemonicLabel}
                </label>
                <HelpTooltip content={t.tooltips.mnemonic} label={t.step1.mnemonicLabel} />
              </div>
              <button
                type="button"
                onClick={() => setShowMnemonic((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                {showMnemonic ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{showMnemonic ? t.step1.hideSecret : t.step1.showSecret}</span>
              </button>
            </div>

            {showMnemonic ? (
              <textarea
                id="mnemonic-input"
                dir="ltr"
                rows={2}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                value={form.mnemonic}
                onPaste={onSecretClipboardTouch}
                onChange={(e) => onUpdateForm((p) => ({ ...p, mnemonic: e.target.value }))}
                placeholder={t.step1.mnemonicPlaceholder}
                className={cn(inputClass, 'font-mono text-xs leading-relaxed')}
              />
            ) : (
              <input
                id="mnemonic-input"
                type="password"
                dir="ltr"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                value={form.mnemonic}
                onPaste={onSecretClipboardTouch}
                onChange={(e) => onUpdateForm((p) => ({ ...p, mnemonic: e.target.value }))}
                placeholder={t.step1.mnemonicPlaceholder}
                className={cn(inputClass, 'font-mono text-xs')}
              />
            )}
            {fieldErrors.mnemonic && (
              <p className="text-xs text-[var(--destructive)]">{fieldErrors.mnemonic}</p>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-4 sm:max-w-md">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <label htmlFor="start-index" className="block text-xs font-medium text-[var(--foreground)]">
                  {t.step1.startIndexLabel}
                </label>
                <HelpTooltip
                  content={t.tooltips.derivationRange}
                  label={t.step1.startIndexLabel}
                />
              </div>
              <NumericInput
                id="start-index"
                integer
                min={0}
                max={1_000_000}
                fallbackValue={0}
                value={form.startIndex}
                onCommit={(val) => onUpdateForm((p) => ({ ...p, startIndex: val }))}
                className={cn(inputClass, 'font-mono tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="end-index" className="block text-xs font-medium text-[var(--foreground)]">
                {t.step1.endIndexLabel}
              </label>
              <NumericInput
                id="end-index"
                integer
                min={0}
                max={1_000_000}
                fallbackValue={0}
                value={form.endIndex}
                onCommit={(val) => onUpdateForm((p) => ({ ...p, endIndex: val }))}
                className={cn(inputClass, 'font-mono tabular-nums')}
              />
            </div>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">{t.step1.rangeHint}</p>
          {fieldErrors.endIndex && (
            <p className="text-xs text-[var(--destructive)]">{fieldErrors.endIndex}</p>
          )}
        </div>

        {/* 4. Gas Funding Source */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {t.step1.gasFunderSection}
            </h3>
            <HelpTooltip content={t.tooltips.gasFunder} label={t.step1.gasFunderSection} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onUpdateForm((p) => ({ ...p, gasFunderMode: 'index0' }))}
              className={cn(
                'flex flex-col items-start gap-1 rounded-xl border p-4 text-start transition-colors cursor-pointer',
                form.gasFunderMode === 'index0'
                  ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]',
              )}
            >
              <span className="text-sm font-semibold text-[var(--foreground)]">
                {t.step1.funderIndex0}
              </span>
              <span className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                {t.step1.funderIndex0Desc}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateForm((p) => ({ ...p, gasFunderMode: 'customKey' }))}
              className={cn(
                'flex flex-col items-start gap-1 rounded-xl border p-4 text-start transition-colors cursor-pointer',
                form.gasFunderMode === 'customKey'
                  ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]',
              )}
            >
              <span className="text-sm font-semibold text-[var(--foreground)]">
                {t.step1.funderCustomKey}
              </span>
              <span className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                {t.step1.funderCustomKeyDesc}
              </span>
            </button>
          </div>

          {form.gasFunderMode === 'customKey' &&
            !(isWorkerSessionActive && hasLoadedCustomFunderKey) && (
              <div className="space-y-1.5">
                {isWorkerSessionActive && !hasLoadedCustomFunderKey && (
                  <p className="text-xs text-[var(--warning)]">
                    {t.step1.workerSessionCustomKeyPrompt}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="funder-private-key"
                      className="block text-xs font-medium text-[var(--foreground)]"
                    >
                      {t.step1.funderPrivateKeyLabel}
                    </label>
                    <HelpTooltip
                      content={t.tooltips.funderPrivateKey}
                      label={t.step1.funderPrivateKeyLabel}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFunderKey((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {showFunderKey ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{showFunderKey ? t.step1.hideSecret : t.step1.showSecret}</span>
                  </button>
                </div>
                <input
                  id="funder-private-key"
                  type={showFunderKey ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={form.gasFunderPrivateKey}
                  onPaste={onSecretClipboardTouch}
                  onChange={(e) =>
                    onUpdateForm((p) => ({ ...p, gasFunderPrivateKey: e.target.value }))
                  }
                  placeholder="0x..."
                  className={cn(inputClass, 'font-mono text-xs')}
                />
                {fieldErrors.gasFunderPrivateKey && (
                  <p className="text-xs text-[var(--destructive)]">
                    {fieldErrors.gasFunderPrivateKey}
                  </p>
                )}
              </div>
            )}
        </div>

        {/* Treasury Destination */}
        <div className="space-y-1.5 pt-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="treasury-address"
              className="block text-xs font-medium text-[var(--foreground)]"
            >
              {t.step1.treasuryLabel}
            </label>
            <HelpTooltip
              content={t.tooltips.treasuryAddress}
              label={t.step1.treasuryLabel}
            />
          </div>
          <input
            id="treasury-address"
            type="text"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            value={form.treasuryAddress}
            onChange={(e) => onUpdateForm((p) => ({ ...p, treasuryAddress: e.target.value }))}
            placeholder={t.step1.treasuryPlaceholder}
            className={cn(inputClass, 'font-mono text-xs')}
          />
          {fieldErrors.treasuryAddress && (
            <p className="text-xs text-[var(--destructive)]">{fieldErrors.treasuryAddress}</p>
          )}
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-[var(--warning)]/35 bg-[var(--warning-subtle)] px-3 py-2.5 text-xs leading-relaxed text-[var(--warning)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{t.step1.cexDepositWarning}</p>
          </div>
        </div>
      </div>

      {/* Primary Action */}
      <div className="flex items-center justify-end border-t border-[var(--border)] pt-6">
        <Button size="lg" variant="primary" disabled={isScanning} onClick={onStartScan}>
          {isScanning && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{isScanning ? t.step1.scanningCta : t.step1.scanCta}</span>
        </Button>
      </div>
    </section>
  );
}
