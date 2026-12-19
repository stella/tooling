// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { beforeEach as setup } from "bun:test";

import { createTestState } from "@stll/test-kit/test-state";

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
setup(() => state.setEnv("A", "setup"));
const state = createTestState({ file: import.meta.path, config: {} });
