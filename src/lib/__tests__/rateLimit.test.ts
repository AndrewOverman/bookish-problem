import { createRateLimiter, sleep } from '../rateLimit';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** Starts `count` waits and records which have had their turn. */
function queue(wait: ReturnType<typeof createRateLimiter>, count: number, signal?: AbortSignal) {
  const started: number[] = [];
  const done = Array.from({ length: count }, (_, i) => wait(signal).then(() => started.push(i)));
  return { started, done };
}

describe('createRateLimiter', () => {
  it('lets a burst up to the limit straight through', async () => {
    const { started } = queue(createRateLimiter(3), 3);
    await jest.advanceTimersByTimeAsync(0);
    expect(started).toEqual([0, 1, 2]);
  });

  it('spaces out calls beyond the limit, in order', async () => {
    const { started } = queue(createRateLimiter(3), 6);
    await jest.advanceTimersByTimeAsync(0);
    expect(started).toEqual([0, 1, 2]);
    await jest.advanceTimersByTimeAsync(999);
    expect(started).toEqual([0, 1, 2]);
    await jest.advanceTimersByTimeAsync(1);
    expect(started).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('never starts more than the limit in any one second', async () => {
    const times: number[] = [];
    const wait = createRateLimiter(3);
    for (let i = 0; i < 12; i++) wait().then(() => times.push(Date.now()));
    await jest.advanceTimersByTimeAsync(5000);
    expect(times).toHaveLength(12);
    times.forEach((t, i) => {
      if (i >= 3) expect(t - times[i - 3]).toBeGreaterThanOrEqual(1000);
    });
  });

  it('gives a turn back after a quiet spell', async () => {
    const wait = createRateLimiter(3);
    queue(wait, 3);
    await jest.advanceTimersByTimeAsync(1000);
    const { started } = queue(wait, 3);
    await jest.advanceTimersByTimeAsync(0);
    expect(started).toEqual([0, 1, 2]);
  });

  it('drops an aborted waiter without using its turn', async () => {
    const wait = createRateLimiter(1);
    await wait();
    const controller = new AbortController();
    const aborted = wait(controller.signal);
    const next = queue(wait, 1);
    controller.abort();
    await expect(aborted).rejects.toBeDefined();
    await jest.advanceTimersByTimeAsync(1000);
    expect(next.started).toEqual([0]);
  });

  it('rejects at once when already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createRateLimiter(3)(controller.signal)).rejects.toBeDefined();
  });
});

describe('sleep', () => {
  it('resolves after the wait', async () => {
    let done = false;
    sleep(500).then(() => (done = true));
    await jest.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it('stops waiting when aborted', async () => {
    const controller = new AbortController();
    const waiting = sleep(10_000, controller.signal);
    controller.abort();
    await expect(waiting).rejects.toBeDefined();
  });
});
