import SweeperWorker from '@/crypto/sweeper.worker?worker';
import type {
  CheckFunderCompleteData,
  CheckFunderRequestPayload,
  ExecuteItemUpdateData,
  ExecuteRequestPayload,
  ScanCompleteData,
  ScanRequestPayload,
  WorkerErrorCode,
  WorkerRequest,
  WorkerResponse,
} from '@/crypto/worker-types';

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
}

function sanitizeWorkerDiagnostic(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/0x[0-9a-fA-F]{64}/g, '[REDACTED_HEX]')
    .replace(/(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])/g, '[REDACTED_HEX]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return fallback;
  }
  return cleaned.length > 240 ? `${cleaned.slice(0, 239)}…` : cleaned;
}

function formatWorkerErrorEvent(event: ErrorEvent): string {
  const msg = typeof event.message === 'string' ? event.message.trim() : '';
  const filename =
    typeof event.filename === 'string' && event.filename.trim()
      ? event.filename.trim().split('/').pop() ?? ''
      : '';
  const location =
    filename && typeof event.lineno === 'number' && event.lineno > 0
      ? ` (${filename}:${event.lineno})`
      : filename
        ? ` (${filename})`
        : '';

  if (msg) {
    return sanitizeWorkerDiagnostic(`${msg}${location}`, 'Web Worker failed to execute');
  }
  return sanitizeWorkerDiagnostic(
    `Web Worker failed to load or crashed${location}`,
    'Web Worker failed to load or crashed',
  );
}

export class SweeperWorkerError extends Error {
  public readonly code: WorkerErrorCode;
  public readonly expectedChainId?: number;
  public readonly actualChainId?: number;

  constructor(
    code: WorkerErrorCode,
    message: string,
    extra?: { expectedChainId?: number; actualChainId?: number },
  ) {
    super(message);
    this.code = code;
    this.expectedChainId = extra?.expectedChainId;
    this.actualChainId = extra?.actualChainId;
  }
}

export class SweeperWorkerController {
  private worker: WorkerLike | null = null;
  private createWorker: () => WorkerLike;
  private counter = 0;

  private activeResolve: ((value: unknown) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeId: string | null = null;

  private onScanProgressCb: ((p: { completed: number; total: number; stage: string }) => void) | null =
    null;
  private onExecuteItemUpdateCb: ((update: ExecuteItemUpdateData) => void) | null = null;

  constructor(factory?: () => WorkerLike) {
    this.createWorker = factory ?? (() => new SweeperWorker());
  }

  private teardownBrokenWorker(w: WorkerLike): void {
    try {
      w.terminate();
    } catch {
      // Ignore if worker already terminated
    }
    if (this.worker === w) {
      this.worker = null;
    }
  }

  private ensureWorker(): WorkerLike {
    if (!this.worker) {
      const w = this.createWorker();
      w.onmessage = (event) => this.handleMessage(event.data);
      w.onerror = (event) => {
        const reject = this.activeReject;
        this.clearPending();
        this.teardownBrokenWorker(w);
        if (reject) {
          reject(new SweeperWorkerError('UNKNOWN', formatWorkerErrorEvent(event)));
        }
      };
      w.onmessageerror = () => {
        const reject = this.activeReject;
        this.clearPending();
        this.teardownBrokenWorker(w);
        if (reject) {
          reject(
            new SweeperWorkerError(
              'UNKNOWN',
              'Web Worker message could not be deserialized',
            ),
          );
        }
      };
      this.worker = w;
    }
    return this.worker;
  }

  private clearPending(): void {
    this.activeResolve = null;
    this.activeReject = null;
    this.activeId = null;
    this.onScanProgressCb = null;
    this.onExecuteItemUpdateCb = null;
  }

  private handleMessage(msg: WorkerResponse): void {
    if (msg.type === 'SCAN_PROGRESS') {
      if (msg.id === this.activeId && this.onScanProgressCb) {
        this.onScanProgressCb(msg.payload);
      }
      return;
    }

    if (msg.type === 'EXECUTE_ITEM_UPDATE') {
      if (msg.id === this.activeId && this.onExecuteItemUpdateCb) {
        this.onExecuteItemUpdateCb(msg.payload);
      }
      return;
    }

    if (msg.type === 'WIPED') {
      return;
    }

    if (msg.type === 'ERROR' && msg.id === 'worker_global') {
      const reject = this.activeReject;
      this.clearPending();
      if (this.worker) {
        this.teardownBrokenWorker(this.worker);
      }
      reject?.(
        new SweeperWorkerError(msg.payload.code, msg.payload.message, {
          expectedChainId: msg.payload.expectedChainId,
          actualChainId: msg.payload.actualChainId,
        }),
      );
      return;
    }

    if (msg.id !== this.activeId) {
      return;
    }

    const resolve = this.activeResolve;
    const reject = this.activeReject;
    this.clearPending();

    if (msg.type === 'ERROR') {
      reject?.(
        new SweeperWorkerError(msg.payload.code, msg.payload.message, {
          expectedChainId: msg.payload.expectedChainId,
          actualChainId: msg.payload.actualChainId,
        }),
      );
      return;
    }

    if (
      msg.type === 'SCAN_COMPLETE' ||
      msg.type === 'CHECK_FUNDER_COMPLETE' ||
      msg.type === 'EXECUTE_COMPLETE'
    ) {
      resolve?.(msg.payload);
    }
  }

  private nextId(prefix: string): string {
    this.counter += 1;
    return `${prefix}_${this.counter}_${Date.now()}`;
  }

  private cancelPendingBeforeNewRequest(): void {
    const prevReject = this.activeReject;
    this.clearPending();
    if (prevReject) {
      prevReject(new SweeperWorkerError('CANCELLED', 'Superseded by a newer worker request'));
    }
  }

  public scan(
    payload: ScanRequestPayload,
    onProgress?: (p: { completed: number; total: number; stage: string }) => void,
  ): Promise<ScanCompleteData> {
    this.cancelPendingBeforeNewRequest();
    const worker = this.ensureWorker();
    const id = this.nextId('scan');
    return new Promise<ScanCompleteData>((resolve, reject) => {
      this.activeId = id;
      this.activeResolve = resolve as (value: unknown) => void;
      this.activeReject = reject;
      this.onScanProgressCb = onProgress ?? null;
      worker.postMessage({ id, type: 'SCAN', payload });
    });
  }

  public checkFunder(payload: CheckFunderRequestPayload): Promise<CheckFunderCompleteData> {
    this.cancelPendingBeforeNewRequest();
    const worker = this.ensureWorker();
    const id = this.nextId('funder');
    return new Promise<CheckFunderCompleteData>((resolve, reject) => {
      this.activeId = id;
      this.activeResolve = resolve as (value: unknown) => void;
      this.activeReject = reject;
      worker.postMessage({ id, type: 'CHECK_FUNDER', payload });
    });
  }

  public execute(
    payload: ExecuteRequestPayload,
    onItemUpdate?: (update: ExecuteItemUpdateData) => void,
  ): Promise<{ paused: boolean; completedCount: number; failedCount: number }> {
    this.cancelPendingBeforeNewRequest();
    const worker = this.ensureWorker();
    const id = this.nextId('exec');
    return new Promise((resolve, reject) => {
      this.activeId = id;
      this.activeResolve = resolve as (value: unknown) => void;
      this.activeReject = reject;
      this.onExecuteItemUpdateCb = onItemUpdate ?? null;
      worker.postMessage({ id, type: 'EXECUTE', payload });
    });
  }

  public pause(): void {
    this.worker?.postMessage({ id: 'pause', type: 'PAUSE' } as WorkerRequest);
  }

  public cancel(): void {
    this.worker?.postMessage({ id: 'cancel', type: 'CANCEL' } as WorkerRequest);
  }

  /**
   * Sends WIPE to zero all Uint8Array buffers inside the worker, then terminates the worker instance.
   */
  public wipeAndTerminate(): void {
    const reject = this.activeReject;
    this.clearPending();
    if (reject) {
      reject(new SweeperWorkerError('CANCELLED', 'Session wiped and worker terminated'));
    }
    if (this.worker) {
      try {
        this.worker.postMessage({ id: 'wipe', type: 'WIPE' } as WorkerRequest);
      } catch {
        // Ignore if worker already terminated
      }
      this.worker.terminate();
      this.worker = null;
    }
  }

  public hasActiveWorker(): boolean {
    return this.worker !== null;
  }
}
