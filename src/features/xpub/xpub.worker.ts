/// <reference lib="webworker" />

import { createXpubWorkerEngine } from './xpub-engine';
import { sanitizeXpubErrorMessage } from './xpub-errors';
import type { XpubWorkerRequest, XpubWorkerResponse } from './xpub-types';

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

const engine = createXpubWorkerEngine({
  post: (msg: XpubWorkerResponse) => {
    workerScope.postMessage(msg);
  },
});

workerScope.onmessage = (event: MessageEvent<XpubWorkerRequest>) => {
  engine.handleMessage(event.data);
};

workerScope.addEventListener('error', (event: ErrorEvent) => {
  event.preventDefault();
  workerScope.postMessage({
    id: 'worker_global',
    type: 'ERROR',
    payload: {
      code: 'UNKNOWN',
      message: sanitizeXpubErrorMessage(
        event.error ?? event.message,
        'Offline xpub Web Worker crashed unexpectedly',
      ),
    },
  } satisfies XpubWorkerResponse);
});

workerScope.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
  event.preventDefault();
  workerScope.postMessage({
    id: 'worker_global',
    type: 'ERROR',
    payload: {
      code: 'UNKNOWN',
      message: sanitizeXpubErrorMessage(
        event.reason,
        'Unhandled rejection in offline xpub Web Worker',
      ),
    },
  } satisfies XpubWorkerResponse);
});
