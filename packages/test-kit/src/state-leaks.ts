import { panic } from "better-result";
import { afterEach, beforeEach, jest } from "bun:test";
import { writeSync } from "node:fs";

import { effectiveEnvValue, TZ } from "./env-restore.ts";
import { restoreRealTimers } from "./fake-timers.ts";
import { lastTestFile } from "./watchdog-policy.ts";

/**
 * After every test, puts back the process state a test changed without a
 * fixture that undoes it: `process.env` keys and Bun's fake timers. Writes
 * made through `createTestState` or a file's own `afterEach` are undone
 * before this check runs, so only a leak reaches it.
 */

// CI log readers match this prefix to count leaks in report mode.
export const TEST_STATE_LEAK_MARKER = "Test leaked state:";

/** `enforce` fails the leaking test; `report` prints the leak and goes on. */
export type StateLeakMode = "enforce" | "report";

export class TestStateLeakError extends Error {
  override readonly name = "TestStateLeakError";
}

type EnvSnapshot = ReadonlyMap<string, string>;

const snapshotEnv = (): EnvSnapshot => {
  const snapshot = new Map<string, string>();
  // TZ always has a zone in effect, listed or not.
  for (const key of new Set([...Object.keys(process.env), TZ])) {
    const value = effectiveEnvValue(key);
    if (value !== undefined) {
      snapshot.set(key, value);
    }
  }
  return snapshot;
};

/** Keys added, removed or changed since `before`, restoring each. */
const restoreEnv = (before: EnvSnapshot): readonly string[] => {
  const after = snapshotEnv();
  const changed = [...new Set([...before.keys(), ...after.keys()])]
    .filter((key) => before.get(key) !== after.get(key))
    .toSorted();
  for (const key of changed) {
    const value = before.get(key);
    if (value === undefined) {
      Reflect.deleteProperty(process.env, key);
    } else {
      process.env[key] = value;
    }
  }
  return changed;
};

/**
 * Fake timers a test left on. Report mode discards the pending ones unrun:
 * Bun reports a callback that throws while timers drain as an error of the
 * run, which would fail the run that report mode must let pass.
 */
type FakeTimerLeak =
  | { readonly type: "none" }
  | { readonly type: "drain" }
  | { readonly type: "discarded"; readonly pending: number };

const fakeTimerLeakText = (leak: FakeTimerLeak): string | undefined => {
  switch (leak.type) {
    case "none":
      return undefined;
    case "drain":
      return "left fake timers on";
    case "discarded":
      return leak.pending === 0
        ? "left fake timers on"
        : `left fake timers on with ${leak.pending} pending ${leak.pending === 1 ? "timer" : "timers"}, discarded unrun`;
    default:
      leak satisfies never;
      return panic("Unhandled fake timer leak");
  }
};

export const stateLeakMessage = ({
  file,
  envKeys,
  fakeTimers,
}: {
  readonly file: string | undefined;
  readonly envKeys: readonly string[];
  readonly fakeTimers: FakeTimerLeak;
}): string | undefined => {
  const timers = fakeTimerLeakText(fakeTimers);
  const leaks = [
    ...(envKeys.length > 0
      ? [`changed process.env ${envKeys.join(", ")}`]
      : []),
    ...(timers === undefined ? [] : [timers]),
  ];
  if (leaks.length === 0) {
    return undefined;
  }
  return `${TEST_STATE_LEAK_MARKER} ${file ?? "a test"} ${leaks.join(" and ")}; restored. Write env through createTestState and scope fake timers with useFakeTimers.`;
};

const inspectFakeTimers = (mode: StateLeakMode): FakeTimerLeak => {
  if (!jest.isFakeTimers()) {
    return { type: "none" };
  }
  switch (mode) {
    case "enforce":
      return { type: "drain" };
    case "report": {
      const pending = jest.getTimerCount();
      jest.clearAllTimers();
      jest.useRealTimers();
      return { type: "discarded", pending };
    }
    default:
      mode satisfies never;
      return panic("Unhandled state leak mode");
  }
};

/** Registers the check for every test file of the run; call it from a preload. */
export const installStateLeakCheck = (mode: StateLeakMode): void => {
  let before: EnvSnapshot | undefined;
  beforeEach(() => {
    before = snapshotEnv();
  });
  afterEach(() => {
    const envKeys = before === undefined ? [] : restoreEnv(before);
    const fakeTimers = inspectFakeTimers(mode);
    const message = stateLeakMessage({
      file: lastTestFile(Bun.main, process.cwd()),
      envKeys,
      fakeTimers,
    });
    if (message === undefined) {
      return;
    }
    switch (mode) {
      case "enforce":
        if (fakeTimers.type === "drain") {
          try {
            restoreRealTimers();
          } catch (error) {
            // Bun 1.5 propagates callback errors out of runOnlyPendingTimers.
            // Keep the leak diagnostic alongside the original exception.
            writeSync(2, `${message}\n`);
            throw error;
          }
        }
        throw new TestStateLeakError(message);
      case "report":
        // Synchronous, like the watchdog: the line must land before exit.
        writeSync(2, `${message}\n`);
        return;
      default:
        mode satisfies never;
        panic("Unhandled state leak mode");
    }
  });
};
