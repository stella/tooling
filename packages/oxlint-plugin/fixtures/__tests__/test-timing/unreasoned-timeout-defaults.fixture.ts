// `test-timing/no-unreasoned-timeout` with default options: no helper owns a
// budget and no fixture factory forwards one.

import { test } from "bun:test";

import { propertyTestTimeout } from "@fixture/property-testing";
import { createTestState } from "@fixture/test-state";

// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
test("helper budget", () => {}, propertyTestTimeout(30_000));
// expect-clean: test-timing/no-unreasoned-timeout
test("at the default", () => {}, 5000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
test("above the default", () => {}, 5001);
// expect-clean: test-timing/no-unreasoned-timeout
createTestState({ file: import.meta.path, config: {} }).beforeAll(
  async () => {},
  30_000,
);
