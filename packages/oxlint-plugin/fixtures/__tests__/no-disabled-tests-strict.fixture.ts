// `bun-test-hygiene/no-disabled-tests` with `{ strict: true }` (set for this
// file in the root oxlint config): every disabled registration is rejected,
// with or without a reason, including the conditional forms.

import { describe, it, test, xdescribe, xit } from "bun:test";

declare const noop: () => void;

// A reason does not exempt a disabled test in a strict suite.
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.skip("reasoned skip", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.todo("todo");
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(true)("conditional skip", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
it.todoIf(true)("conditional todo", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xit("xit", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xdescribe("xdescribe", noop);
if (process.env.CI) {
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skip("branch skip", noop);
}
// expect-clean: bun-test-hygiene/no-disabled-tests
test("active", noop);
