// `test-timing/no-unreasoned-timeout` configured with
// `defaultTimeoutMs: 10000` and `playwrightTestModules` naming the file
// helpers/test.ts.

import { test } from "bun:test";

import { test as e2e } from "./helpers/test";
import { test as upstream } from "@playwright/test";

// expect-clean: test-timing/no-unreasoned-timeout
test("within the configured default", () => {}, 10_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
test("above the configured default", () => {}, 10_001);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
e2e.setTimeout(120_000);
// expect-clean: test-timing/no-unreasoned-timeout
upstream.setTimeout(120_000);
