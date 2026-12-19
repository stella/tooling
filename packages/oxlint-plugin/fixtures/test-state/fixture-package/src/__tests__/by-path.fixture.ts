// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// Inside its package the fixture is imported by relative path.
import { test } from "bun:test";

import { createTestState } from "../test-state";

createTestState({ file: import.meta.path, config: {} });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
test.concurrent("shared state", () => {});
