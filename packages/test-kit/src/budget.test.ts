import { describe, expect, test } from "bun:test";

import { createCpuBudget, processCpuMs } from "./budget.ts";
import { createTestClock } from "./clock.ts";

const counter = () => {
  let value = 0;
  return {
    read: () => value,
    add: (milliseconds: number) => {
      value += milliseconds;
    },
  };
};

describe("cpu budget", () => {
  test("counts CPU time from its own start, not wall time", async () => {
    const cpu = counter();
    cpu.add(5000);
    const clock = createTestClock();
    const budget = createCpuBudget({
      limitMs: 100,
      hangAfterMs: 10_000,
      cpu: cpu.read,
      clock,
    });
    // Waiting spends no CPU, however long it takes.
    await clock.advance(9000);
    expect(budget.check()).toEqual({
      type: "running",
      spentMs: 0,
      remainingMs: 100,
    });
    cpu.add(99);
    expect(budget.check()).toEqual({
      type: "running",
      spentMs: 99,
      remainingMs: 1,
    });
    cpu.add(1);
    expect(budget.check()).toEqual({ type: "spent", spentMs: 100 });
  });

  test("an exited child's CPU time counts toward the budget", () => {
    const cpu = counter();
    const budget = createCpuBudget({
      limitMs: 100,
      hangAfterMs: 10_000,
      cpu: cpu.read,
      clock: createTestClock(),
    });
    budget.chargeChild({ cpuTime: { total: 60_000n } });
    cpu.add(40);
    expect(budget.check()).toEqual({ type: "spent", spentMs: 100 });
  });

  test("a child that has not exited cannot be charged", () => {
    const budget = createCpuBudget({ limitMs: 100, hangAfterMs: 10_000 });
    expect(() => budget.chargeChild(undefined)).toThrow("has exited");
  });

  test("the wall-clock ceiling reports a hang, even with budget left or spent", async () => {
    const cpu = counter();
    const clock = createTestClock();
    const budget = createCpuBudget({
      limitMs: 100,
      hangAfterMs: 1000,
      cpu: cpu.read,
      clock,
    });
    cpu.add(10);
    await clock.advance(1000);
    expect(budget.check()).toEqual({ type: "hung", spentMs: 10, wallMs: 1000 });
    cpu.add(500);
    expect(budget.check()).toEqual({
      type: "hung",
      spentMs: 510,
      wallMs: 1000,
    });
  });

  test("limits must be positive, finite durations", () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createCpuBudget({ limitMs: bad, hangAfterMs: 1 })).toThrow(
        "limitMs",
      );
      expect(() => createCpuBudget({ limitMs: 1, hangAfterMs: bad })).toThrow(
        "hangAfterMs",
      );
    }
  });
});

describe("process CPU time", () => {
  // A sleeping process spends no CPU; a spinning one spends it all. The
  // bounds hold on a loaded machine because neither depends on speed.
  test("grows with work and not with waiting", async () => {
    const beforeWait = processCpuMs();
    await Bun.sleep(300);
    const waited = processCpuMs() - beforeWait;
    expect(waited).toBeLessThan(150);

    const beforeWork = processCpuMs();
    let spins = 0;
    while (processCpuMs() - beforeWork < 50) {
      spins += 1;
    }
    expect(spins).toBeGreaterThan(0);
  });

  test("a child's own CPU time comes from its resource usage", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "-e",
        "const end = process.cpuUsage().user + 50_000; while (process.cpuUsage().user < end) {}",
      ],
      { stdout: "ignore", stderr: "inherit", timeout: 30_000 },
    );
    expect(await child.exited).toBe(0);
    const budget = createCpuBudget({
      limitMs: 50,
      hangAfterMs: 10_000,
      cpu: () => 0,
    });
    budget.chargeChild(child.resourceUsage());
    expect(budget.check().type).toBe("spent");
  });
});
