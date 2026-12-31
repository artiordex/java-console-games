/** Shared bounded waiting for the app's cross-tab Web Lock requests. */

export type StorageLockManager = {
  request<T>(
    name: string,
    options: { mode: 'exclusive'; signal?: AbortSignal },
    callback: () => T | Promise<T>,
  ): Promise<T>;
};

export class StorageWaitInterrupted extends Error {
  constructor() {
    super('저장 대기 시간이 끝났습니다. 다시 시도해 주세요.');
    this.name = 'StorageWaitInterrupted';
  }
}

const WAIT_LIMIT_MS = 12_000;

/**
 * Run work under an exclusive lock, bounding only the time spent waiting for
 * the lock. Once the callback starts, work is allowed to finish normally.
 */
export async function withStorageLock<T>(
  locks: StorageLockManager | undefined,
  name: string,
  work: () => T | Promise<T>,
): Promise<T> {
  if (!locks) return work();

  const controller = new AbortController();
  let waiting = true;
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectInterrupted!: (reason: StorageWaitInterrupted) => void;
  let interruptedError: StorageWaitInterrupted | undefined;

  const doc = typeof document === 'undefined' ? undefined : document;
  const visible = (): boolean => {
    if (!doc) return true;
    if (typeof doc.hidden === 'boolean') return !doc.hidden;
    return doc.visibilityState !== 'hidden';
  };

  const interruption = new Promise<never>((_resolve, reject) => {
    rejectInterrupted = reject;
  });

  const stopTimer = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const cleanup = (): void => {
    stopTimer();
    doc?.removeEventListener('visibilitychange', onVisibilityChange);
  };

  const interrupt = (): void => {
    if (!waiting) return;
    waiting = false;
    timedOut = true;
    interruptedError = new StorageWaitInterrupted();
    cleanup();
    // Set the public rejection before aborting; an abort-aware manager may
    // reject its request synchronously from the signal event.
    rejectInterrupted(interruptedError);
    controller.abort();
  };

  const startTimer = (): void => {
    if (!waiting || timer !== undefined || !visible()) return;
    timer = setTimeout(() => {
      timer = undefined;
      // Background tabs can still deliver a queued timer after visibility
      // changed. In that case, wait for the next visible interval instead.
      if (waiting && visible()) interrupt();
    }, WAIT_LIMIT_MS);
  };

  function onVisibilityChange(): void {
    stopTimer();
    if (visible()) startTimer();
  }

  doc?.addEventListener('visibilitychange', onVisibilityChange);
  startTimer();

  const enter = async (): Promise<T> => {
    // A non-compliant or delayed manager can call back after abort. Do not
    // allow that late callback to perform a write without holding the lock.
    if (!waiting) {
      if (timedOut && interruptedError) throw interruptedError;
      throw new StorageWaitInterrupted();
    }
    waiting = false;
    cleanup();
    return await work();
  };

  try {
    const request = locks.request(name, {
      mode: 'exclusive',
      signal: controller.signal,
    }, enter);
    const guardedRequest = Promise.resolve(request).catch(error => {
      if (timedOut && interruptedError) throw interruptedError;
      throw error;
    });
    return await Promise.race([guardedRequest, interruption]);
  } finally {
    waiting = false;
    cleanup();
  }
}
