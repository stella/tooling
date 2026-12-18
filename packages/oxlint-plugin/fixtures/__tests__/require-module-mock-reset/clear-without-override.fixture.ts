// `mockClear()` suffices when nothing overrides the implementation.

import { beforeEach, mock, test } from "bun:test";

const dependency = mock(() => 1);
beforeEach(() => dependency.mockClear());
// expect-clean: bun-test-hygiene/require-module-mock-reset
test("covered", () => dependency());
