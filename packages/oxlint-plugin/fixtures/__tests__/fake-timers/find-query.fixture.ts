// `no-wait-for-under-fake-timers` on a `findBy*` query, the only retrying
// query this file spells.

import { jest, test } from "bun:test";

declare const screen: { findByText: (text: string) => Promise<unknown> };

test("a find query", async () => {
  jest.useFakeTimers();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await screen.findByText("ready");
});
