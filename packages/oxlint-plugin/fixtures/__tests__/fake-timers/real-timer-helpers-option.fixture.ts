// `no-wait-for-under-fake-timers` with `realTimerHelpers` and
// `fakeTimerInstallers` naming `./clock.ts`: the configured helpers restore
// and install, and test-kit's default helpers no longer do.

import { describe, jest, test } from "bun:test";
import { restoreRealTimers, useFakeTimers } from "@stll/test-kit";

import { backToRealTime, toFakeTime } from "./clock.js";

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

describe("the configured installer", () => {
  test("unsafe", async () => {
    toFakeTime();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("the default installer, not configured", () => {
  test("real", async () => {
    useFakeTimers();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});
