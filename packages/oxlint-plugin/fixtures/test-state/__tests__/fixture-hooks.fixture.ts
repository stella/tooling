// Per-test hooks and the fixture's own beforeAll are the supported setup.
import { afterEach, beforeEach, describe } from "bun:test";

import { createTestState } from "@stll/test-kit/test-state";

const state = createTestState({ file: import.meta.path, config: {} });
// expect-clean: no-direct-test-state/no-direct-test-state
beforeEach(() => state.setEnv("A", "setup"));
afterEach(() => state.setEnv("A", "teardown"));
describe("nested", () => {
  state.beforeAll(() => state.setEnv("A", "file"));
});
