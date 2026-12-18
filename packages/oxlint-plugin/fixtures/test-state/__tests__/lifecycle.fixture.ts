// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// Writes are reported whether or not the file uses the fixture, and a file
// using it runs serially.
import { test } from "bun:test";

import { createTestState } from "@stll/test-kit/test-state";

createTestState({ file: import.meta.path, config: {} });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env.A = "changed";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
delete process.env.B;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
test.concurrent("shared state", () => {});
