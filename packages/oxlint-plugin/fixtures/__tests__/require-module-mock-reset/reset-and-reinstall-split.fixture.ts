// The default implementation must be reinstalled in the hook that resets it.

import { afterEach, beforeEach, mock, test } from "bun:test";

const dependency = mock(() => 1);
beforeEach(() => dependency.mockReset());
afterEach(() => dependency.mockImplementation(() => 1));
// oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
test("starts without its default", () => dependency());
