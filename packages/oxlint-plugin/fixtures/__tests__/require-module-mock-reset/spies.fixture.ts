// Spy lifecycles for `bun-test-hygiene/require-module-mock-reset`. Each case
// sits in a describe block of its own, so one case's hooks cannot reach
// another's spies.

import { afterEach, beforeEach, describe, mock, spyOn, test } from "bun:test";

// oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
spyOn(console, "log");

// Mocks created inside a helper or a test are not module-level mocks.
// expect-clean: bun-test-hygiene/require-module-mock-reset
const makeMock = () => mock();

describe("ignores mocks created inside tests and helper callbacks", () => {
  // expect-clean: bun-test-hygiene/require-module-mock-reset
  test("local", () => {
    mock();
    makeMock();
  });
});

describe("accepts a spy created in beforeEach and restored in afterEach", () => {
  // expect-clean: bun-test-hygiene/require-module-mock-reset
  beforeEach(() => spyOn(console, "log"));
  afterEach(() => mock.restore());
  test("covered", () => undefined);
});

describe("reports a spy when restore is in beforeEach", () => {
  // oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
  beforeEach(() => spyOn(console, "log"));
  beforeEach(() => mock.restore());
  test("uncovered", () => undefined);
});

describe("reports a spy created in a test that nothing restores", () => {
  // oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
  test("leaks", () => spyOn(console, "log"));
});

describe("accepts a spy created in a test and restored in afterEach", () => {
  afterEach(() => mock.restore());
  // expect-clean: bun-test-hygiene/require-module-mock-reset
  test("restored", () => spyOn(console, "log"));
});

describe("accepts a test that restores its own spy in finally", () => {
  test("restores", () => {
    // expect-clean: bun-test-hygiene/require-module-mock-reset
    const log = spyOn(console, "log").mockImplementation(() => undefined);
    try {
      console.log(1);
    } finally {
      log.mockRestore();
    }
  });
});

describe("reports a test whose own restore skips failures or another spy", () => {
  test("restores only on success", () => {
    // oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
    const log = spyOn(console, "log");
    log.mockRestore();
  });
  test("restores another spy", () => {
    // oxlint-disable-next-line bun-test-hygiene/require-module-mock-reset
    const warn = spyOn(console, "warn");
    // expect-clean: bun-test-hygiene/require-module-mock-reset
    const log = spyOn(console, "log");
    try {
      console.log(1);
    } finally {
      log.mockRestore();
    }
    void warn;
  });
});

describe("inherits a parent describe afterEach for a nested spy", () => {
  afterEach(() => mock.restore());
  describe("nested", () => {
    // expect-clean: bun-test-hygiene/require-module-mock-reset
    beforeEach(() => spyOn(console, "log"));
    test("covered", () => undefined);
  });
});
