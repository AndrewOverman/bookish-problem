/** The error a wait rejects with when its signal aborts, so callers can tell it from a failure. */
function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

/** Resolves after `ms`, or rejects as soon as `signal` aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError(signal));
    const cancel = () => {
      clearTimeout(timer);
      reject(abortError(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

/**
 * Lets at most `perSecond` calls start in any one second: a short burst goes straight through,
 * and anything beyond it waits its turn in order. A waiter whose signal aborts leaves the queue
 * without using a turn, so typing fast doesn't hold up the search that counts.
 */
export function createRateLimiter(perSecond: number) {
  // When the last `perSecond` turns started, oldest first.
  const starts: number[] = [];
  const waiting: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const drain = () => {
    timer = null;
    while (waiting.length) {
      const now = Date.now();
      if (starts.length === perSecond && now - starts[0] < 1000) {
        timer = setTimeout(drain, starts[0] + 1000 - now);
        return;
      }
      if (starts.length === perSecond) starts.shift();
      starts.push(now);
      waiting.shift()!();
    }
  };

  return function wait(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError(signal));
      const go = () => {
        signal?.removeEventListener('abort', cancel);
        resolve();
      };
      const cancel = () => {
        const i = waiting.indexOf(go);
        if (i >= 0) waiting.splice(i, 1);
        reject(abortError(signal!));
      };
      signal?.addEventListener('abort', cancel, { once: true });
      waiting.push(go);
      if (!timer) drain();
    });
  };
}
