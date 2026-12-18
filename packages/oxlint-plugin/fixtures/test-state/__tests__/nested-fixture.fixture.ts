// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { describe } from "bun:test";

import { createTestState } from "@stll/test-kit/test-state";

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
describe("nested", () => {
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  createTestState({ file: import.meta.path, config: {} });
});
