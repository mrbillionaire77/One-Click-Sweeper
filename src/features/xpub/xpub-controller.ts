import XpubWorker from './xpub.worker?worker';
import { sanitizeXpubErrorMessage } from './xpub-engine';
import type {
  XpubCreateResult,
  XpubErrorCode,
  XpubExtractResult,
  XpubWordCount,
  XpubWorkerRequest,
  XpubWorkerResponse,
} from './xpub-types';

export interface XpubWorkerLike {
  postMessage(message: XpubWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<XpubWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
}

export class XpubWorkerError extends Error {
  public readonly code: XpubErrorCode;

  constructor(code: XpubErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class XpubWorkerController {
  private worker: XpubWorkerLike | null = null;
  private createWorker: () => XpubWorkerLike;
  private counter = 0;

  private activeId: string | null = null;
  private activeResolve: ((value: unknown) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;

  constructor(factory?: () => XpubWorkerLike) {
    this.createWorker = factory ?? (() => new XpubWorker());
  }

  private clearPending(): void {
    this.activeId = null;
    this.activeResolve = null;
    this.activeReject = null;
  }

  private teardownBrokenWorker(w: XpubWorkerLike): void {
    try {
      w.terminate();
    } catch {
      // Ignore if already terminated
    }
    if (this.worker === w) {
      this.worker = null;
    }
  }

  private ensureWorker(): XpubWorkerLike {
    if (!this.worker) {
      const w = this.createWorker();
      w.onmessage = (event) => this.handleMessage(event.data);
      w.onerror = (event) => {
        const reject = this.activeReject;
        this.clearPending();
        this.teardownBrokenWorker(w);
        reject?.(
          new XpubWorkerError(
            'UNKNOWN',
            sanitizeXpubErrorMessage(event.message, 'Offline xpub Web Worker failed to load'),
          ),
        );
      };
      w.onmessageerror = () => {
        const reject = this.activeReject;
        this.clearPending();
        this.teardownBrokenWorker(w);
        reject?.(new XpubWorkerError('UNKNOWN', 'Offline worker message could not be decoded'));
      };
      this.worker = w;
    }
    return this.worker;
  }

  private handleMessage(msg: XpubWorkerResponse): void {
    if (msg.type === 'WIPED') {
      return;
    }
    if (msg.type === 'ERROR' && msg.id === 'worker_global') {
      const reject = this.activeReject;
      this.clearPending();
      if (this.worker) {
        this.teardownBrokenWorker(this.worker);
      }
      reject?.(new XpubWorkerError(msg.payload.code, msg.payload.message));
      return;
    }
    if (msg.id !== this.activeId) {
      return;
    }
    const resolve = this.activeResolve;
    const reject = this.activeReject;
    this.clearPending();

    if (msg.type === 'ERROR') {
      reject?.(new XpubWorkerError(msg.payload.code, msg.payload.message));
      return;
    }
    if (msg.type === 'RESULT') {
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
    prevReject?.(new XpubWorkerError('CANCELLED', 'Superseded by a newer offline request'));
  }

  public createWallet(wordCount: XpubWordCount): Promise<XpubCreateResult> {
    this.cancelPendingBeforeNewRequest();
    const worker = this.ensureWorker();
    const id = this.nextId('create');
    return new Promise<XpubCreateResult>((resolve, reject) => {
      this.activeId = id;
      this.activeResolve = resolve as (value: unknown) => void;
      this.activeReject = reject;
      worker.postMessage({ id, type: 'CREATE_WALLET', payload: { wordCount } });
    });
  }

  public extractXpub(mnemonic: string): Promise<XpubExtractResult> {
    this.cancelPendingBeforeNewRequest();
    const worker = this.ensureWorker();
    const id = this.nextId('extract');
    return new Promise<XpubExtractResult>((resolve, reject) => {
      this.activeId = id;
      this.activeResolve = resolve as (value: unknown) => void;
      this.activeReject = reject;
      worker.postMessage({ id, type: 'EXTRACT_XPUB', payload: { mnemonic } });
    });
  }

  public wipeAndTerminate(): void {
    const reject = this.activeReject;
    this.clearPending();
    reject?.(new XpubWorkerError('CANCELLED', 'Session wiped and offline worker terminated'));
    if (this.worker) {
      try {
        this.worker.postMessage({ id: 'wipe', type: 'WIPE' });
      } catch {
        // Ignore if already terminated
      }
      this.worker.terminate();
      this.worker = null;
    }
  }
}
