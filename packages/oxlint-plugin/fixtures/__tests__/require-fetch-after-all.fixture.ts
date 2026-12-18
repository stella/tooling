// Passive regression fixture for `bun-test-hygiene/require-fetch-after-all`.
//
// Each `oxlint-disable-next-line` suppresses an assignment the rule MUST flag;
// if the rule regresses, the unused directive fails the lint run.

import * as bt from "bun:test";
import { afterAll, beforeAll, describe } from "bun:test";

declare const replacement: typeof fetch;

describe("paired", () => {
  const originalFetch = globalThis.fetch;
  beforeAll(() => {
    // expect-clean: bun-test-hygiene/require-fetch-after-all
    globalThis.fetch = replacement;
  });
  afterAll(() => {
    globalThis.fetch = originalFetch;
  });
});

describe("leaking", () => {
  beforeAll(() => {
    // oxlint-disable-next-line bun-test-hygiene/require-fetch-after-all
    globalThis.fetch = replacement;
  });
});

describe("leaking through a computed member", () => {
  beforeAll(() => {
    // oxlint-disable-next-line bun-test-hygiene/require-fetch-after-all, typescript/dot-notation -- the computed form is the case under test
    globalThis["fetch"] = replacement;
  });
});

describe("restored only by a sibling", () => {
  describe("leaking", () => {
    beforeAll(() => {
      // oxlint-disable-next-line bun-test-hygiene/require-fetch-after-all
      globalThis.fetch = replacement;
    });
  });
  describe("sibling", () => {
    const originalFetch = globalThis.fetch;
    afterAll(() => {
      globalThis.fetch = originalFetch;
    });
  });
});

describe("namespace hooks", () => {
  describe("leaking", () => {
    bt.beforeAll(() => {
      // oxlint-disable-next-line bun-test-hygiene/require-fetch-after-all
      globalThis.fetch = replacement;
    });
  });
  describe("paired", () => {
    const originalFetch = globalThis.fetch;
    bt.beforeAll(() => {
      // expect-clean: bun-test-hygiene/require-fetch-after-all
      globalThis.fetch = replacement;
    });
    bt.afterAll(() => {
      globalThis.fetch = originalFetch;
    });
  });
});

describe("restored only on a local named globalThis", () => {
  beforeAll(() => {
    // oxlint-disable-next-line bun-test-hygiene/require-fetch-after-all
    globalThis.fetch = replacement;
  });
  afterAll(() => {
    // oxlint-disable-next-line no-shadow-restricted-names -- the shadowed global is the case under test
    const globalThis = { fetch: replacement };
    globalThis.fetch = replacement;
  });
});
