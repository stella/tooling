import { panic } from "better-result";
import { jest } from "bun:test";

import { createTestClock, type TestClock } from "./clock.ts";

type TimerCallback = (...args: unknown[]) => void;
type Timer = {
  args: unknown[];
  callback: TimerCallback;
  dueAt: number;
  id: number;
  interval: number | undefined;
  sequence: number;
};

export type FakeTimers = {
  clock: TestClock;
  setTimeout: (
    callback: TimerCallback,
    delay?: number,
    ...args: unknown[]
  ) => number;
  setInterval: (
    callback: TimerCallback,
    delay?: number,
    ...args: unknown[]
  ) => number;
  clearTimeout: (id: number) => void;
  clearInterval: (id: number) => void;
  advance: (milliseconds: number) => Promise<void>;
  runAll: () => Promise<void>;
  pendingTimers: () => number;
};

const MAX_TIMER_CALLBACKS = 10_000;
let fakeTimersScopeActive = false;

const normalizeDelay = (delay: number) =>
  Number.isFinite(delay) && delay > 0 ? delay : 0;

const buildFakeTimers = ({
  clock = createTestClock(),
}: { clock?: TestClock } = {}): FakeTimers => {
  let id = 0;
  let sequence = 0;
  const timers = new Map<number, Timer>();
  const schedule = (
    callback: TimerCallback,
    delay = 0,
    interval?: number,
    args: unknown[] = [],
  ) => {
    const normalizedDelay = normalizeDelay(delay);
    const timer = {
      args,
      callback,
      dueAt: clock.monotonic() + normalizedDelay,
      id: ++id,
      interval,
      sequence: sequence++,
    };
    timers.set(timer.id, timer);
    return timer.id;
  };
  const nextDue = (target = Number.POSITIVE_INFINITY) =>
    [...timers.values()]
      .filter((timer) => timer.dueAt <= target)
      .sort(
        (left, right) =>
          left.dueAt - right.dueAt || left.sequence - right.sequence,
      )
      .at(0);
  const drain = async (target: number) => {
    let callbackCount = 0;
    for (;;) {
      const timer = nextDue(target);
      if (timer === undefined) break;
      if (++callbackCount > MAX_TIMER_CALLBACKS) {
        throw new Error(
          `timer run exceeded ${String(MAX_TIMER_CALLBACKS)} callbacks; clear self-rescheduling timers first`,
        );
      }
      const timeUntilDue = timer.dueAt - clock.monotonic();
      if (timeUntilDue > 0) await clock.advance(timeUntilDue);
      if (!timers.delete(timer.id)) continue;
      if (timer.interval !== undefined) {
        timer.dueAt += timer.interval;
        timer.sequence = sequence++;
        timers.set(timer.id, timer);
      }
      timer.callback(...timer.args);
      await Promise.resolve();
    }
  };
  const advance = async (milliseconds: number) => {
    if (!Number.isFinite(milliseconds) || milliseconds < 0)
      throw new RangeError("advance must be finite and non-negative");
    const target = clock.monotonic() + milliseconds;
    await drain(target);
    const remaining = target - clock.monotonic();
    if (remaining > 0) await clock.advance(remaining);
  };
  return {
    clock,
    setTimeout: (callback, delay, ...args) =>
      schedule(callback, delay, undefined, args),
    setInterval: (callback, delay = 0, ...args) => {
      const normalizedDelay = normalizeDelay(delay);
      return schedule(
        callback,
        normalizedDelay,
        Math.max(normalizedDelay, 1),
        args,
      );
    },
    clearTimeout: (timerId) => {
      timers.delete(timerId);
    },
    clearInterval: (timerId) => {
      timers.delete(timerId);
    },
    advance,
    runAll: async () => {
      await drain(Number.POSITIVE_INFINITY);
    },
    pendingTimers: () => timers.size,
  };
};

/**
 * @deprecated A second fake-timer mechanism beside Bun's. Use
 * `useFakeTimers()`, or pass a `Clock` to code that sleeps.
 */
export const createFakeTimers: typeof buildFakeTimers = buildFakeTimers;

/**
 * @deprecated A second fake-timer mechanism beside Bun's. Use
 * `useFakeTimers()`, or pass a `Clock` to code that sleeps.
 */
export const withFakeTimers = async <T>(
  fn: (timers: FakeTimers) => T | Promise<T>,
): Promise<T> => {
  if (fakeTimersScopeActive) {
    throw new Error("withFakeTimers scopes must not overlap");
  }
  fakeTimersScopeActive = true;
  const timers = buildFakeTimers();
  const originals = { clearInterval, clearTimeout, setInterval, setTimeout };
  Reflect.set(globalThis, "setTimeout", timers.setTimeout);
  Reflect.set(globalThis, "setInterval", timers.setInterval);
  Reflect.set(globalThis, "clearTimeout", timers.clearTimeout);
  Reflect.set(globalThis, "clearInterval", timers.clearInterval);
  try {
    return await fn(timers);
  } finally {
    Reflect.set(globalThis, "setTimeout", originals.setTimeout);
    Reflect.set(globalThis, "setInterval", originals.setInterval);
    Reflect.set(globalThis, "clearTimeout", originals.clearTimeout);
    Reflect.set(globalThis, "clearInterval", originals.clearInterval);
    fakeTimersScopeActive = false;
  }
};

type RestoreRealTimersOptions = {
  /** Drain only this much fake time when a deliberately pending long timer exists. */
  advanceMs: number;
};

/**
 * Returns to real timers after firing every timeout Bun's fake clock holds.
 *
 * Bun discards pending fake timeouts when real timers return. A library that
 * keeps module state until its timeout fires (focus and dismiss timers) then
 * never clears it, and the tests after it in the same file wait on that state
 * until they time out. The fake clock advances only to the latest timeout
 * pending now, so an interval cannot keep the restore running.
 *
 * A no-op while timers are real, so a shared teardown can call it after every
 * test.
 */
export const restoreRealTimers = (options?: RestoreRealTimersOptions): void => {
  if (!jest.isFakeTimers()) {
    return;
  }
  // Real timers return even when a pending callback throws, so the throw
  // fails this test without leaving the next one on a fake clock.
  try {
    if (options) {
      jest.advanceTimersByTime(options.advanceMs);
    } else {
      jest.runOnlyPendingTimers();
    }
  } finally {
    jest.useRealTimers();
  }
};

type UseFakeTimersOptions = {
  /** The fake clock's start, as `jest.useFakeTimers({ now })` takes it. */
  now?: number | Date;
  /** How the scope's end drains pending timers; see `restoreRealTimers`. */
  restore?: RestoreRealTimersOptions;
};

/**
 * Bun's fake timers for one scope: `using timers = useFakeTimers();`. The
 * scope's end restores real timers through `restoreRealTimers`, even when the
 * test throws. Drive the clock with `jest.advanceTimersByTime` and friends.
 */
export const useFakeTimers = ({
  now,
  restore,
}: UseFakeTimersOptions = {}): Disposable => {
  if (jest.isFakeTimers()) {
    panic(
      "Fake timers are already on: end the outer useFakeTimers scope first",
    );
  }
  jest.useFakeTimers(now === undefined ? undefined : { now });
  return {
    [Symbol.dispose]: () => {
      restoreRealTimers(restore);
    },
  };
};
