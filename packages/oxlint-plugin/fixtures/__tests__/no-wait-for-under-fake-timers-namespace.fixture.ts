// `no-wait-for-under-fake-timers` follows a namespace-imported framework's
// hooks and fake-timer object, here from Vitest.

import * as t from "vitest";

declare const waitFor: (check: () => boolean) => Promise<void>;

t.beforeEach(() => t.vi.useFakeTimers());
t.test("unsafe", async () => {
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});
