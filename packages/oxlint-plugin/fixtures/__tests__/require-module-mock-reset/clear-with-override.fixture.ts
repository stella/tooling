// `mockClear()` keeps an override a test installed.

import { beforeEach, mock, test } from "bun:test";

const dependency = mock(() => 1);
beforeEach(() => dependency.mockClear());
// oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
test("uncovered", () => dependency.mockReturnValue(2));
