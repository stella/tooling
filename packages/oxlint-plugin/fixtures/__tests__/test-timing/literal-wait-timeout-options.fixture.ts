// `test-timing/no-literal-wait-timeout` configured with
// `playwrightExpectModules` naming the file helpers/test.ts: only its
// `expect` is Playwright's.

import { expect as upstream } from "@playwright/test";

import { expect } from "./helpers/test";

declare const locator: unknown;

// oxlint-disable-next-line test-timing/no-literal-wait-timeout -- fixture
await expect(locator).toBeVisible({ timeout: 3000 });
// expect-clean: test-timing/no-literal-wait-timeout
await upstream(locator).toBeVisible({ timeout: 3000 });
