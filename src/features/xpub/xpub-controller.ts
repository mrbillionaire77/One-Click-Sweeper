import XpubWorker from './xpub.worker?worker';
import { sanitizeXpubErrorMessage } from './xpub-errors';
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
    w.onmessage = null;
    w.onerror = null;
    w.onmessageerror = null;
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
      w.onmessage = (event) => {
        if (this.worker !== w) return;
        this.handleMessage(event.data);
      };
      w.onerror = (event) => {
        if (this.worker !== w) return;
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
        if (this.worker !== w) return;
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

  /**
   * Race-free acknowledged worker wipe:
   * 1. Synchronously detaches the current worker so any immediate subsequent request spawns a fresh worker.
   * 2. Cancels any pending request on the detached worker.
   * 3. Sends `{ id: wipeId, type: 'WIPE' }` and awaits matching `{ id: wipeId, type: 'WIPED' }`
   *    (bounded by `timeoutMs`) before terminating the detached worker. Always resolves cleanly.
   */
  public wipeAndTerminate(timeoutMs = 1_500): Promise<void> {
    const oldWorker = this.worker;
    this.worker = null;

    const reject = this.activeReject;
    this.clearPending();
    reject?.(new XpubWorkerError('CANCELLED', 'Session wiped and offline worker terminated'));

    if (!oldWorker) {
      return Promise.resolve();
    }

    oldWorker.onmessage = null;
    oldWorker.onerror = null;
    oldWorker.onmessageerror = null;

    const wipeId = this.nextId('wipe');

    return new Promise<void>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        oldWorker.onmessage = null;
        oldWorker.onerror = null;
        oldWorker.onmessageerror = null;
        try {
          oldWorker.terminate();
        } catch {
          // Ignore if already terminated
        }
        resolve();
      };

      oldWorker.onmessage = (event: MessageEvent<XpubWorkerResponse>) => {
        const msg = event.data;
        if (msg && msg.type === 'WIPED' && msg.id === wipeId) {
          finish();
        }
      };
      oldWorker.onerror = () => finish();
      oldWorker.onmessageerror = () => finish();

      const safeTimeout = Number.isFinite(timeoutMs) && timeoutMs >= 0 ? timeoutMs : 1_500;
      timer = setTimeout(finish, safeTimeout);

      try {
        oldWorker.postMessage({ id: wipeId, type: 'WIPE' });
      } catch {
        finish();
      }
    });
  }
}
