// A module of the same name in another package is no fixture.
import { test } from "bun:test";

import { createTestState } from "../test-state";

createTestState({ file: import.meta.path, config: {} });
// expect-clean: no-direct-test-state/no-direct-test-state
test.concurrent("shared state", () => {});
