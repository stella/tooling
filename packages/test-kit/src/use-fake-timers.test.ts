import { afterEach, expect, jest, test } from "bun:test";

import { restoreRealTimers, useFakeTimers } from "./fake-timers.ts";

afterEach(() => restoreRealTimers());

const realTurn = async (): Promise<void> => {
  // real-time: only real time can show a discarded fake timeout never fires.
  await Bun.sleep(20);
};

test("Bun discards a pending fake timeout when real timers return directly", async () => {
  jest.useFakeTimers();
  let fired = 0;
  setTimeout(() => {
    fired += 1;
  }, 1);
  jest.useRealTimers();
  await realTurn();

  expect(fired).toBe(0);
});

test("restoring fires each pending fake timeout once, then runs on real timers", async () => {
  jest.useFakeTimers();
  const fired: string[] = [];
  setTimeout(() => {
    fired.push("timeout");
    setTimeout(() => {
      fired.push("follow-up");
    }, 1);
  }, 60_000);

  restoreRealTimers();

  expect(jest.isFakeTimers()).toBe(false);
  expect(fired).toEqual(["timeout"]);
  await realTurn();
  expect(fired).toEqual(["timeout"]);
});

test("restoring returns while an interval is still scheduled", () => {
  jest.useFakeTimers();
  let ticks = 0;
  const interval = setInterval(() => {
    ticks += 1;
  }, 1000);
  setTimeout(() => undefined, 3000);

  restoreRealTimers();
  clearInterval(interval);

  expect(jest.isFakeTimers()).toBe(false);
  expect(ticks).toBe(3);
});

test("bounded restoring flushes short cleanup without expiring a long deadline", async () => {
  jest.useFakeTimers();
  const fired: string[] = [];
  setTimeout(() => {
    fired.push("cleanup");
  }, 100);
  setTimeout(() => {
    fired.push("deadline");
  }, 30_000);

  restoreRealTimers({ advanceMs: 1000 });

  expect(jest.isFakeTimers()).toBe(false);
  expect(fired).toEqual(["cleanup"]);
  await realTurn();
  expect(fired).toEqual(["cleanup"]);
});

test("restoring on real timers leaves them untouched", async () => {
  let fired = 0;
  setTimeout(() => {
    fired += 1;
  }, 1);

  restoreRealTimers();

  expect(jest.isFakeTimers()).toBe(false);
  await realTurn();
  expect(fired).toBe(1);
});

test("a fake timer scope restores real timers when it ends, firing what is pending", () => {
  const fired: string[] = [];
  {
    using _timers = useFakeTimers({ now: 1_000_000 });
    expect(jest.isFakeTimers()).toBe(true);
    expect(Date.now()).toBe(1_000_000);
    setTimeout(() => {
      fired.push("cleanup");
    }, 500);
  }
  expect(jest.isFakeTimers()).toBe(false);
  expect(fired).toEqual(["cleanup"]);
});

test("a fake timer scope restores real timers when the test throws inside it", () => {
  const run = () => {
    using _timers = useFakeTimers();
    throw new RangeError("inside the scope");
  };
  expect(run).toThrow("inside the scope");
  expect(jest.isFakeTimers()).toBe(false);
});

test("a bounded scope end leaves a long deadline unfired", () => {
  const fired: string[] = [];
  {
    using _timers = useFakeTimers({ restore: { advanceMs: 1000 } });
    setTimeout(() => {
      fired.push("cleanup");
    }, 100);
    setTimeout(() => {
      fired.push("deadline");
    }, 30_000);
  }
  expect(fired).toEqual(["cleanup"]);
});

test("fake timer scopes do not nest", () => {
  using _outer = useFakeTimers();
  expect(() => useFakeTimers()).toThrow("already on");
});
