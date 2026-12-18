// `mock.restore()` covers spies only: the first test using a module mock
// without a named reset is reported, once.

import { beforeEach, mock, test } from "bun:test";

const dependency = mock(() => 1);
beforeEach(() => mock.restore());
// oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
test("uncovered", () => dependency());
test("also uncovered", () => dependency());
