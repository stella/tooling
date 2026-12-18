// Passive regression fixture for `test-timing/no-literal-wait-timeout`, with
// the default `playwrightExpectModules`.
//
// Each `oxlint-disable-next-line` suppresses a timeout the rule MUST flag; if
// the rule regresses, the unused directive fails the lint run.

import { expect, expect as check } from "@playwright/test";
import { waitFor as waitUntil } from "@testing-library/react";
import * as testing from "@testing-library/react";

declare const ready: () => void;
declare const gone: unknown;
declare const panel: unknown;
declare const within: (element: unknown) => {
  findAllByRole: (role: string, options: unknown, wait: unknown) => unknown;
};
declare const screen: {
  findByText: (text: string, options: unknown, wait: unknown) => unknown;
};
declare const read: () => unknown;
declare const work: () => unknown;
declare const page: { getByRole: (role: string) => unknown };
declare const locator: unknown;
declare const config: unknown;
declare const options: unknown;
declare const request: (options: unknown) => Promise<void>;
declare const sharedTimeout: number;
declare const SOME_CONSTANT: number;

// Testing Library wait and query timeouts.
const SHORT = 500 * 2;
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await waitFor(ready, { timeout: 1000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await testing.waitForElementToBeRemoved(gone, { timeout: SHORT });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await screen.findByText("done", undefined, { timeout: 2_000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await within(panel).findAllByRole("row", {}, { timeout: SHORT + 1 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await waitUntil(ready, { timeout: 1000 });
{
  const waitFor = async (_check: () => void, _options: unknown) => {};
  // expect-clean: test-timing/no-literal-wait-timeout
  await waitFor(ready, { timeout: 1000 });
}

// Playwright poll, toPass and locator assertion timeouts.
const COLD_COMPILE_TIMEOUT = 60_000;
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect.poll(read, { timeout: 1000 }).toBe(true);
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(async () => work()).toPass({ timeout: 2000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(page.getByRole("button")).toBeVisible({ timeout: 3000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(locator).toHaveText("done", { timeout: 4000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(locator).toBeVisible({ timeout: 30 * 1000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(locator).not.toBeVisible({ timeout: 3000 });
// expect-clean: test-timing/no-literal-wait-timeout
await expect(locator).toBeVisible({ timeout: COLD_COMPILE_TIMEOUT });

// Every DOM timeout, but named Playwright budgets.
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await waitFor(ready, { timeout: sharedTimeout });
// expect-clean: test-timing/no-literal-wait-timeout
await request({ timeout: 1000 });
// expect-clean: test-timing/no-literal-wait-timeout
await expect.poll(read, { timeout: COLD_COMPILE_TIMEOUT }).toBe(true);
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await screen.findByText("done", undefined, { timeout: SOME_CONSTANT });

// Timeout data compared by generic matchers.
// expect-clean: test-timing/no-literal-wait-timeout
expect(config).toEqual({ timeout: 1000 });
// expect-clean: test-timing/no-literal-wait-timeout
expect(config).toMatchObject({ timeout: 1000 });
// expect-clean: test-timing/no-literal-wait-timeout
expect(options).toStrictEqual({ timeout: 2000 });

// toHaveJSProperty options come from its third argument only.
// expect-clean: test-timing/no-literal-wait-timeout
await expect(locator).toHaveJSProperty("config", { timeout: 1000 });
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(locator).toHaveJSProperty("config", 1, { timeout: 2000 });

// An aliased Playwright expect import.
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await check.poll(read, { timeout: 1000 }).toBe(true);
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await check(locator).toBeVisible({ timeout: 3000 });

// Waits on the shared guard.
// expect-clean: test-timing/no-literal-wait-timeout
await waitFor(ready);
// expect-clean: test-timing/no-literal-wait-timeout
await screen.findByText("done", undefined, undefined);

// A reasoned DOM timeout, but never a reasoned Playwright number.
// real-time: the hook polls the status on its own interval
await waitFor(ready, { timeout: 5000 });
// real-time: the lazy chunk's first load outlasts the guard
await screen.findByText("done", undefined, {
  timeout: 15_000,
});
// real-time: the poll interval is the behaviour under test
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect.poll(read, { timeout: 1000 }).toBe(true);
// timeout: a reason under a different tag
// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await waitFor(ready, { timeout: 5000 });
