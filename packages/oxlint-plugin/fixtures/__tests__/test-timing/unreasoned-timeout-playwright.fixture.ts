// Passive regression fixture for `test-timing/no-unreasoned-timeout` on
// Playwright tests, with the default `playwrightTestModules`.

import { test as e2e } from "@playwright/test";

declare const other: (
  title: string,
  fn: (fixtures: unknown, testInfo: { setTimeout: (ms: number) => void }) => unknown,
) => void;

// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
e2e.setTimeout(120_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
e2e.slow();
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
e2e.describe.configure({ mode: "serial", retries: 2 });
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
e2e.info().setTimeout(60_000);
e2e("e", async ({ page }, testInfo) => {
  void page;
  // oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
  testInfo.setTimeout(90_000);
});
e2e.beforeEach(async ({ page }, testInfo) => {
  void page;
  // oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
  testInfo.setTimeout(90_000);
});
// expect-clean: test-timing/no-unreasoned-timeout
e2e.describe.configure({ mode: "serial" });
other("not playwright", async (_fixtures, testInfo) => {
  // expect-clean: test-timing/no-unreasoned-timeout
  testInfo.setTimeout(90_000);
});
