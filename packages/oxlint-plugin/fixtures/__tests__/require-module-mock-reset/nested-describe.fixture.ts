// A parent describe block's reset covers nested describe blocks.

import { beforeEach, describe, mock, test } from "bun:test";

const dependency = mock();
describe("parent", () => {
  beforeEach(() => dependency.mockReset());
  describe("nested", () => {
    // expect-clean: bun-test-hygiene/require-module-mock-reset
    test("covered", () => dependency());
  });
});
