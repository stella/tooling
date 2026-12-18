// A file without the fixture may run its tests concurrently.
import { test } from "bun:test";

// expect-clean: no-direct-test-state/no-direct-test-state
test.concurrent("independent", () => {});
