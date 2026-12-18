import { panic } from "better-result";

import { type Clock, systemClock } from "./clock.ts";

/**
 * Work budgets measured in CPU time. A wall-clock budget fails when the
 * machine is busy: while other processes hold the cores, the same work takes
 * longer, so the more suites run in parallel, the more of them go red. CPU
 * time counts only the work this process did.
 *
 * Work that waits (on I/O, a timer, another process) spends no CPU time, so a
 * CPU budget alone never ends a stuck run. The wall-clock ceiling does, and
 * reports it as a hang rather than as a spent budget.
 */

/** Milliseconds of CPU time this process has used, across all its threads. */
export type CpuReader = () => number;

/** User plus system CPU time of this process, in milliseconds. */
export const processCpuMs: CpuReader = () => {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
};

/** The part of Bun's `ResourceUsage` a budget reads from an exited child. */
export type ChildUsage = {
  readonly cpuTime: { readonly total: bigint };
};

export type BudgetState =
  | {
      readonly type: "running";
      readonly spentMs: number;
      readonly remainingMs: number;
    }
  | { readonly type: "spent"; readonly spentMs: number }
  | {
      readonly type: "hung";
      readonly spentMs: number;
      readonly wallMs: number;
    };

export type CpuBudget = {
  readonly limitMs: number;
  readonly hangAfterMs: number;
  /** Where the budget stands now; a hang wins over a spent budget. */
  check: () => BudgetState;
  /**
   * Adds the CPU time an exited child used: `subprocess.resourceUsage()`
   * after `exited` resolves, or `spawnSync(...).resourceUsage`. A child's
   * time is not part of this process's own CPU time.
   */
  chargeChild: (usage: ChildUsage | undefined) => void;
};

export type CpuBudgetOptions = {
  /** CPU milliseconds the work may spend. */
  limitMs: number;
  /**
   * Wall-clock milliseconds after which the work counts as hung. Keep it
   * below the test's own timeout so the hang is reported, not cut off.
   */
  hangAfterMs: number;
  /** Where CPU time is read from; tests pass a counter they control. */
  cpu?: CpuReader;
  /** Its monotonic clock measures the hang ceiling. */
  clock?: Clock;
};

const assertDuration = (milliseconds: number, what: string) => {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    panic(`${what} must be a finite, positive number of milliseconds`);
  }
};

/** A budget of `limitMs` CPU milliseconds, starting now. */
export const createCpuBudget = ({
  limitMs,
  hangAfterMs,
  cpu = processCpuMs,
  clock = systemClock,
}: CpuBudgetOptions): CpuBudget => {
  assertDuration(limitMs, "limitMs");
  assertDuration(hangAfterMs, "hangAfterMs");
  const cpuStart = cpu();
  const wallStart = clock.monotonic();
  let childrenMs = 0;
  return {
    limitMs,
    hangAfterMs,
    check: () => {
      const spentMs = cpu() - cpuStart + childrenMs;
      const wallMs = clock.monotonic() - wallStart;
      if (wallMs >= hangAfterMs) {
        return { type: "hung", spentMs, wallMs };
      }
      if (spentMs >= limitMs) {
        return { type: "spent", spentMs };
      }
      return { type: "running", spentMs, remainingMs: limitMs - spentMs };
    },
    chargeChild: (usage) => {
      if (usage === undefined) {
        panic("chargeChild needs the usage of a child that has exited");
      }
      childrenMs += Number(usage.cpuTime.total) / 1000;
    },
  };
};
