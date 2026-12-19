// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { test as run } from "bun:test";

import { createTestState as fixture } from "@stll/test-kit/test-state";

fixture({ file: import.meta.path, config: {} });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
run.concurrent("shared state", () => {});
