// A mock created with a default implementation loses it on `mockReset()`.

import { beforeEach, mock, test } from "bun:test";

const dependency = mock(() => 1);
beforeEach(() => {
  dependency.mockReset();
});
// oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
test("covered", () => dependency());
