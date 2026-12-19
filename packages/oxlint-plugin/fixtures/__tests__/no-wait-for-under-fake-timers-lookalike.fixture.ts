// `no-wait-for-under-fake-timers` with a module-level function named like
// test-kit's real-timer helper: only the helper's import restores real timers.

import { jest, test } from "bun:test";

declare const waitFor: (check: () => boolean) => Promise<void>;

function restoreRealTimers() {
  return undefined;
}

test("unsafe", async () => {
  jest.useFakeTimers();
  restoreRealTimers();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});
