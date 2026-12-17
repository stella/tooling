import { describe, expect, test } from "bun:test";

import { createTestClock } from "./clock.ts";
import { rejectionOf } from "./rejection.ts";
import {
  BUN_TEST_DEFAULT_TIMEOUT_MS,
  DEFAULT_WAIT_TIMEOUT_MS,
  deferred,
  settledWithin,
  waitFor,
  waitForAbort,
  waitForEvent,
  waitForWithBudget,
  WaitTimeoutError,
} from "./wait.ts";

describe("deferred", () => {
  test("settles once by hand and reports it", async () => {
    const signal = deferred<number>();
    expect(signal.settled()).toBe(false);
    signal.resolve(7);
    expect(signal.settled()).toBe(true);
    expect(await signal.promise).toBe(7);
  });
});

describe("hang guards", () => {
  test("a settled promise wins and clears the guard's sleeper", async () => {
    const clock = createTestClock();
    const value = await settledWithin(Promise.resolve("done"), {
      clock,
      description: "the result",
      timeoutMs: 1000,
    });
    expect(value).toBe("done");
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("a hang fails with what was awaited, on the injected clock", async () => {
    const clock = createTestClock();
    const never = deferred();
    const waiting = settledWithin(never.promise, {
      clock,
      description: "the task to stop",
      timeoutMs: 1000,
    });
    // Handle the rejection before time moves, or it surfaces as unhandled.
    const outcome = waiting.catch((error: unknown) => error);
    await clock.advance(1000);
    const error = await outcome;
    expect(error).toBeInstanceOf(WaitTimeoutError);
    expect(error).toHaveProperty(
      "message",
      "Timed out after 1000 ms waiting for the task to stop",
    );
  });

  test("the default guard fires before bun test's default per-test timeout", async () => {
    expect(DEFAULT_WAIT_TIMEOUT_MS).toBeLessThan(BUN_TEST_DEFAULT_TIMEOUT_MS);
    const clock = createTestClock();
    const never = deferred();
    const waiting = settledWithin(never.promise, {
      clock,
      description: "the default guard",
    });
    const outcome = waiting.catch((error: unknown) => error);
    await clock.advance(DEFAULT_WAIT_TIMEOUT_MS - 1);
    expect(never.settled()).toBe(false);
    expect(clock.pendingSleepers()).toBe(1);
    await clock.advance(1);
    expect(await outcome).toHaveProperty(
      "message",
      `Timed out after ${DEFAULT_WAIT_TIMEOUT_MS} ms waiting for the default guard`,
    );
  });

  test("a rejection passes through unchanged", async () => {
    const clock = createTestClock();
    const waiting = settledWithin(Promise.reject(new Error("boom")), {
      clock,
      description: "x",
    });
    expect(String(await rejectionOf(waiting))).toContain("boom");
  });
});

describe("event waits", () => {
  test("resolves with the next event and removes its listener", async () => {
    const clock = createTestClock();
    const target = new EventTarget();
    const waiting = waitForEvent(target, "ping", { clock });
    const event = new Event("ping");
    target.dispatchEvent(event);
    expect(await waiting).toBe(event);
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("an abort resolves with its reason, also when it already happened", async () => {
    const clock = createTestClock();
    const controller = new AbortController();
    const waiting = waitForAbort(controller.signal, { clock });
    controller.abort("lease lost");
    expect(await waiting).toBe("lease lost");
    expect(await waitForAbort(controller.signal, { clock })).toBe("lease lost");
  });
});

describe("waitForWithBudget", () => {
  test("a stalled probe shares the original deadline across attempts", async () => {
    const clock = createTestClock();
    const seen: number[] = [];
    const signals: AbortSignal[] = [];
    const waiting = waitForWithBudget(
      async ({ signal, remainingMs }) => {
        signals.push(signal);
        seen.push(remainingMs());
        if (signals.length > 1) {
          await clock.sleep(1000, { signal });
        }
        return undefined;
      },
      {
        clock,
        description: "the browser reply",
        timeoutMs: 100,
        intervalMs: 25,
      },
    );
    const rejected = rejectionOf(waiting);
    await clock.advance(25);
    clock.setTime(0);
    await clock.advance(75);
    expect(await rejected).toMatchObject({
      name: "WaitTimeoutError",
      description: "the browser reply",
    });
    expect(seen).toEqual([100, 75]);
    expect(signals[0]).toBe(signals[1]);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[0]?.reason).toHaveProperty("name", "AbortError");
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("a failed probe releases its signal and preserves the error", async () => {
    const clock = createTestClock();
    const failure = new Error("failed probe");
    const observed = deferred<AbortSignal>();
    const error = await rejectionOf(
      waitForWithBudget(
        ({ signal }) => {
          observed.resolve(signal);
          throw failure;
        },
        { clock, description: "the probe" },
      ),
    );
    expect(error).toBe(failure);
    expect((await observed.promise).reason).toHaveProperty(
      "name",
      "AbortError",
    );
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("invalid timeouts fail before any probe runs", async () => {
    let calls = 0;
    for (const timeoutMs of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const error = await rejectionOf(
        waitForWithBudget(
          () => {
            calls += 1;
            return true;
          },
          { timeoutMs, description: "a result" },
        ),
      );
      expect(String(error)).toContain("timeoutMs");
    }
    expect(calls).toBe(0);
  });

  test("a successful wait releases its signal and timer", async () => {
    const clock = createTestClock();
    const signal = await waitForWithBudget(({ signal }) => signal, {
      clock,
      description: "a result",
    });
    expect(signal.aborted).toBe(true);
    expect(clock.pendingSleepers()).toBe(0);
  });
});

describe("waitFor", () => {
  test("re-checks on the clock's cadence until the probe yields a value", async () => {
    const clock = createTestClock();
    let probes = 0;
    const waiting = waitFor(
      () => {
        probes += 1;
        return probes === 3 ? "ready" : undefined;
      },
      { clock, description: "the row", intervalMs: 50 },
    );
    await clock.advance(100);
    expect(await waiting).toBe("ready");
    expect(probes).toBe(3);
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("a throwing probe fails the wait at once", async () => {
    const clock = createTestClock();
    const waiting = waitFor(
      () => {
        throw new Error("bad state");
      },
      { clock, description: "x" },
    );
    expect(String(await rejectionOf(waiting))).toContain("bad state");
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("gives up after the hang guard and stops probing", async () => {
    const clock = createTestClock();
    let probes = 0;
    const waiting = waitFor(
      () => {
        probes += 1;
        return undefined;
      },
      { clock, description: "a value", intervalMs: 100, timeoutMs: 1000 },
    );
    const outcome = waiting.catch((error: unknown) => error);
    await clock.advance(1000);
    expect(await outcome).toBeInstanceOf(WaitTimeoutError);
    const probesAtTimeout = probes;
    await clock.advance(1000);
    expect(probes).toBe(probesAtTimeout);
  });

  test("a probe that never settles still hits the hang guard", async () => {
    const clock = createTestClock();
    const stuck = deferred<string | undefined>();
    let probes = 0;
    const waiting = waitFor(
      async () => {
        probes += 1;
        return stuck.promise;
      },
      { clock, description: "a stuck probe", timeoutMs: 500 },
    );
    const outcome = waiting.catch((error: unknown) => error);
    await clock.advance(500);
    expect(await outcome).toBeInstanceOf(WaitTimeoutError);
    // A late answer after the deadline is ignored and polling has stopped.
    stuck.resolve(undefined);
    await clock.advance(1000);
    expect(probes).toBe(1);
    expect(clock.pendingSleepers()).toBe(0);
  });

  test("a probe failing after the deadline is not reported again", async () => {
    const clock = createTestClock();
    const stuck = deferred<string | undefined>();
    const waiting = waitFor(async () => stuck.promise, {
      clock,
      description: "a late failure",
      timeoutMs: 100,
    });
    const outcome = waiting.catch((error: unknown) => error);
    await clock.advance(100);
    expect(await outcome).toBeInstanceOf(WaitTimeoutError);
    // An unhandled rejection here would fail this test in the runner.
    stuck.reject(new Error("late"));
    await clock.advance(10);
    expect(await outcome).toBeInstanceOf(WaitTimeoutError);
  });

  test("refuses a non-positive interval", async () => {
    expect(
      String(
        await rejectionOf(
          waitFor(() => 1, { description: "x", intervalMs: 0 }),
        ),
      ),
    ).toContain("positive");
  });
});
