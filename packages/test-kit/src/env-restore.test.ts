import { expect, test } from "bun:test";

import { createTestState } from "./test-state.ts";

const state = createTestState({ file: import.meta.path, config: {} });
const januaryOffset = () => new Date(Date.UTC(2024, 0, 15)).getTimezoneOffset();
const originalTz = process.env.TZ;
const originalOffset = januaryOffset();

test("a fixture sets TZ and local time follows", () => {
  state.setEnv("TZ", "America/New_York");
  expect(januaryOffset()).toBe(300);
});

test("the next test runs in the original zone", () => {
  expect(januaryOffset()).toBe(originalOffset);
  state.deleteEnv("TZ");
  expect(process.env.TZ).toBeUndefined();
});

test("a deleted TZ is restored too", () => {
  expect(januaryOffset()).toBe(originalOffset);
  // An unset TZ comes back as the zone in use, not as unset.
  expect(process.env.TZ).toBe(
    originalTz ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
});
