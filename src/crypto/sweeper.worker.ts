/// <reference lib="webworker" />

import { createWorkerEngine, sanitizeErrorMessage } from '@/crypto/worker-engine';
import type { WorkerRequest, WorkerResponse } from '@/crypto/worker-types';

const engine = createWorkerEngine({
  post: (message: WorkerResponse) => {
    self.postMessage(message);
  },
});

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  void engine.handleMessage(event.data);
};

self.onerror = (event) => {
  const err =
    typeof event === 'string'
      ? event
      : event instanceof ErrorEvent
        ? (event.error ?? event.message)
        : 'Uncaught Web Worker error';
  self.postMessage({
    id: 'worker_global',
    type: 'ERROR',
    payload: {
      code: 'UNKNOWN',
      message: sanitizeErrorMessage(err, 'Uncaught Web Worker error'),
    },
  } satisfies WorkerResponse);
};

self.onunhandledrejection = (event: PromiseRejectionEvent) => {
  event.preventDefault();
  self.postMessage({
    id: 'worker_global',
    type: 'ERROR',
    payload: {
      code: 'UNKNOWN',
      message: sanitizeErrorMessage(event.reason, 'Unhandled Web Worker rejection'),
    },
  } satisfies WorkerResponse);
};
