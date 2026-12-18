// A named reset followed by the default implementation, through aliased
// imports, keeps the mock in its default state.

import { afterEach as cleanup, mock as mockFn, test } from "bun:test";

const dependency = mockFn(() => 1);
cleanup(() => {
  dependency.mockReset();
  dependency.mockImplementation(() => 1);
});
// expect-clean: bun-test-hygiene/require-module-mock-reset
test("covered", () => dependency());
