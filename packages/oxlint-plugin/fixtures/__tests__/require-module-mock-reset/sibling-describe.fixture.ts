// A describe block's reset does not cover a sibling describe block.

import { beforeEach, describe, mock, test } from "bun:test";

const dependency = mock();
describe("covered", () => {
  beforeEach(() => dependency.mockReset());
  test("first", () => dependency());
});
describe("sibling", () => {
  // oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
  test("reported", () => dependency());
});
