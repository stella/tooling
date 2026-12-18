// `no-wait-for-under-fake-timers` with `realTimerHelpers` naming
// `./clock.ts`: the configured helper restores real timers, and test-kit's
// default helper no longer does.

import { describe, jest, test } from "bun:test";
import { restoreRealTimers } from "@stll/test-kit";

import { backToRealTime } from "./clock.js";

declare const waitFor: (check: () => boolean) => Promise<void>;

describe("the configured helper", () => {
  test("real again", async () => {
    jest.useFakeTimers();
    backToRealTime();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("the default helper, not configured", () => {
  test("unsafe", async () => {
    jest.useFakeTimers();
    restoreRealTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});
