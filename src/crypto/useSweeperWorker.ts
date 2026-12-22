import { useCallback, useEffect, useRef, useState } from 'react';
import { SweeperWorkerController, SweeperWorkerError } from '@/crypto/worker-controller';
import type {
  CheckFunderCompleteData,
  CheckFunderRequestPayload,
  ExecuteItemUpdateData,
  ExecuteRequestPayload,
  ScanCompleteData,
  ScanRequestPayload,
} from '@/crypto/worker-types';

export interface ScanProgressState {
  completed: number;
  total: number;
  stage: string;
}

export function useSweeperWorker() {
  const controllerRef = useRef<SweeperWorkerController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new SweeperWorkerController();
  }

  const [isScanning, setIsScanning] = useState(false);
  const [isCheckingFunder, setIsCheckingFunder] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgressState | null>(null);
  const [workerError, setWorkerError] = useState<{
    code: string;
    message: string;
    expectedChainId?: number;
    actualChainId?: number;
  } | null>(null);
  const [hasLoadedSecrets, setHasLoadedSecrets] = useState(false);
  const [hasLoadedCustomFunderKey, setHasLoadedCustomFunderKey] = useState(false);

  useEffect(() => {
    const ctrl = controllerRef.current;
    return () => {
      ctrl?.wipeAndTerminate();
    };
  }, []);

  const syncSessionHealth = useCallback((errorCode?: string) => {
    if (errorCode === 'INVALID_SESSION' || !controllerRef.current?.hasActiveWorker()) {
      setHasLoadedSecrets(false);
      setHasLoadedCustomFunderKey(false);
    }
  }, []);

  const clearError = useCallback(() => setWorkerError(null), []);

  const runScan = useCallback(
    async (payload: ScanRequestPayload): Promise<ScanCompleteData | null> => {
      setWorkerError(null);
      setIsScanning(true);
      setScanProgress({
        completed: 0,
        total: payload.endIndex - payload.startIndex + 1,
        stage: 'deriving',
      });
      try {
        const result = await controllerRef.current!.scan(payload, (progress) => {
          setScanProgress(progress);
        });
        setHasLoadedSecrets(true);
        if (payload.gasFunderMode === 'customKey' && payload.gasFunderPrivateKey?.trim()) {
          setHasLoadedCustomFunderKey(true);
        } else if (!payload.reuseLoadedSession && payload.gasFunderMode === 'index0') {
          setHasLoadedCustomFunderKey(false);
        }
        return result;
      } catch (err) {
        if (err instanceof SweeperWorkerError) {
          syncSessionHealth(err.code);
          if (err.code !== 'CANCELLED') {
            setWorkerError({
              code: err.code,
              message: err.message,
              expectedChainId: err.expectedChainId,
              actualChainId: err.actualChainId,
            });
          }
        } else {
          syncSessionHealth();
          setWorkerError({
            code: 'UNKNOWN',
            message: err instanceof Error ? err.message : 'Scan failed',
          });
        }
        return null;
      } finally {
        setIsScanning(false);
      }
    },
    [syncSessionHealth],
  );

  const runCheckFunder = useCallback(
    async (payload: CheckFunderRequestPayload): Promise<CheckFunderCompleteData | null> => {
      setWorkerError(null);
      setIsCheckingFunder(true);
      try {
        return await controllerRef.current!.checkFunder(payload);
      } catch (err) {
        if (err instanceof SweeperWorkerError) {
          syncSessionHealth(err.code);
          if (err.code !== 'CANCELLED') {
            setWorkerError({
              code: err.code,
              message: err.message,
              expectedChainId: err.expectedChainId,
              actualChainId: err.actualChainId,
            });
          }
        } else {
          syncSessionHealth();
          setWorkerError({
            code: 'RPC_ERROR',
            message: err instanceof Error ? err.message : 'Failed to verify funder balance',
          });
        }
        return null;
      } finally {
        setIsCheckingFunder(false);
      }
    },
    [syncSessionHealth],
  );

  const runExecute = useCallback(
    async (
      payload: ExecuteRequestPayload,
      onItemUpdate: (update: ExecuteItemUpdateData) => void,
    ): Promise<{ paused: boolean; completedCount: number; failedCount: number } | null> => {
      setWorkerError(null);
      setIsExecuting(true);
      try {
        return await controllerRef.current!.execute(payload, onItemUpdate);
      } catch (err) {
        if (err instanceof SweeperWorkerError) {
          syncSessionHealth(err.code);
          if (err.code !== 'CANCELLED') {
            setWorkerError({
              code: err.code,
              message: err.message,
              expectedChainId: err.expectedChainId,
              actualChainId: err.actualChainId,
            });
          }
        } else {
          syncSessionHealth();
          setWorkerError({
            code: 'RPC_ERROR',
            message: err instanceof Error ? err.message : 'Execution error',
          });
        }
        return null;
      } finally {
        setIsExecuting(false);
      }
    },
    [syncSessionHealth],
  );

  const pauseExecution = useCallback(() => {
    controllerRef.current?.pause();
  }, []);

  const cancelOperation = useCallback(() => {
    controllerRef.current?.cancel();
  }, []);

  const wipeMemory = useCallback(() => {
    controllerRef.current?.wipeAndTerminate();
    setHasLoadedSecrets(false);
    setHasLoadedCustomFunderKey(false);
    setScanProgress(null);
    setWorkerError(null);
    setIsScanning(false);
    setIsCheckingFunder(false);
    setIsExecuting(false);
  }, []);

  return {
    isScanning,
    isCheckingFunder,
    isExecuting,
    scanProgress,
    workerError,
    hasLoadedSecrets,
    hasLoadedCustomFunderKey,
    clearError,
    runScan,
    runCheckFunder,
    runExecute,
    pauseExecution,
    cancelOperation,
    wipeMemory,
  };
}
