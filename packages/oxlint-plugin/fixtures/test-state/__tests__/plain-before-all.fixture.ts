// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { beforeAll } from "bun:test";

import { createTestState } from "@stll/test-kit/test-state";

const state = createTestState({ file: import.meta.path, config: {} });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
beforeAll(() => state.setEnv("A", "setup"));
