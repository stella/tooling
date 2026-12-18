// Passive regression fixture for `bun-test-hygiene/no-wait-for-under-fake-timers`.
//
// Each `oxlint-disable-next-line` suppresses a wait the rule MUST flag; if the
// rule regresses, the unused directive fails the lint run. Each case sits in a
// describe block of its own, so one case's hooks cannot reach another's tests.

import * as bt from "bun:test";
import {
  afterEach,
  beforeEach,
  beforeEach as setup,
  describe,
  expect,
  jest,
  test,
} from "bun:test";
import * as testKit from "@stll/test-kit";
import { restoreRealTimers } from "@stll/test-kit";

declare const waitFor: (check: () => boolean) => Promise<void>;
declare const waitForElementToBeRemoved: (element: unknown) => Promise<void>;
declare const act: (work: () => unknown) => Promise<void>;
declare const helper: (work: () => Promise<void>) => Promise<void>;
declare const view: {
  findByRole: (role: string) => Promise<unknown>;
  getByRole: (role: string) => unknown;
};
declare const testing: { waitFor: typeof waitFor };
declare const element: unknown;
declare const condition: boolean;
declare const items: readonly number[];

// A module-level function that is never called installs nothing.
function install() {
  jest.useFakeTimers();
}
void install;

describe("reports retrying Testing Library calls after fake timers", () => {
  test("race", async () => {
    jest.useFakeTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await view.findByRole("button");
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitForElementToBeRemoved(element);
  });
});

describe("reports a wait nested in an act callback", () => {
  test("unsafe", async () => {
    jest.useFakeTimers();
    await act(async () => {
      // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
      await waitFor(() => true);
    });
  });
});

describe("reports a deeply nested wait covered by beforeEach", () => {
  beforeEach(() => jest.useFakeTimers());
  test("unsafe", async () => {
    await act(async () => {
      await helper(async () => {
        // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
        await waitFor(() => true);
      });
    });
  });
});

describe("accepts a nested wait after a direct test-body restoration", () => {
  test("safe", async () => {
    jest.useFakeTimers();
    jest.useRealTimers();
    await act(async () => {
      // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
      await waitFor(() => true);
    });
  });
});

describe("ignores a nested restoration before a nested wait", () => {
  test("unsafe", async () => {
    jest.useFakeTimers();
    await act(async () => {
      jest.useRealTimers();
      // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
      await waitFor(() => true);
    });
  });
});

describe("reports waits covered by a fake-timer beforeEach", () => {
  beforeEach(() => jest.useFakeTimers());
  test("race", async () => {
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await testing.waitFor(() => true);
  });
});

describe("resolves an aliased fake-timer hook", () => {
  setup(() => jest.useFakeTimers());
  test("unsafe", async () => {
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("ignores fake timers in an uncalled module-level function declaration", () => {
  test("safe", async () => {
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("treats a function declaration inside a test as possibly active", () => {
  test("unsafe", async () => {
    function installInside() {
      jest.useFakeTimers();
    }
    void installInside;
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("does not treat afterEach restoration as preceding the test", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  test("race", async () => {
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("inherits fake timers through nested describe scopes", () => {
  describe("outer", () => {
    beforeEach(() => jest.useFakeTimers());
    describe("inner", () => {
      test("race", async () => {
        // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
        await waitFor(() => true);
      });
    });
  });
});

describe("uses hook execution order when a later beforeEach restores timers", () => {
  beforeEach(() => jest.useFakeTimers());
  beforeEach(() => jest.useRealTimers());
  test("real again", async () => {
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("accepts synchronous assertions after explicitly driving the clock", () => {
  test("driven", async () => {
    jest.useFakeTimers();
    await act(() => jest.advanceTimersByTime(50));
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    expect(view.getByRole("button")).toBeDefined();
  });
});

describe("accepts a wait after real timers are restored", () => {
  test("real again", async () => {
    jest.useFakeTimers();
    restoreRealTimers();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("accepts the helper through a namespace import", () => {
  test("real again", async () => {
    jest.useFakeTimers();
    testKit.restoreRealTimers();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("does not let a local function named like the helper restore real timers", () => {
  test("unsafe", async () => {
    // oxlint-disable-next-line no-shadow -- a local named like the helper is the case under test
    const restoreRealTimers = () => undefined;
    jest.useFakeTimers();
    restoreRealTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("does not let an uncalled nested helper restore real timers", () => {
  test("unsafe", async () => {
    jest.useFakeTimers();
    const restore = () => jest.useRealTimers();
    void restore;
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("does not let a conditional branch restore real timers", () => {
  test("unsafe", async () => {
    jest.useFakeTimers();
    if (condition) jest.useRealTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("accepts a direct useRealTimers statement before a wait", () => {
  test("safe", async () => {
    jest.useFakeTimers();
    jest.useRealTimers();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("reports when fake timers are reinstalled after a restoration", () => {
  test("unsafe", async () => {
    jest.useRealTimers();
    jest.useFakeTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("reports a conditional fake-timer installation after restoration", () => {
  test("unsafe", async () => {
    jest.useRealTimers();
    if (condition) jest.useFakeTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("reports a looped fake-timer installation after restoration", () => {
  test("unsafe", async () => {
    jest.useRealTimers();
    for (const _item of items) {
      jest.useFakeTimers();
    }
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

// The clock at the wait decides; an installation after it does not.
describe("accepts an installation after a wait that runs on real timers", () => {
  test("safe", async () => {
    jest.useFakeTimers();
    jest.useRealTimers();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
    jest.useFakeTimers();
  });
});

describe("accepts a restoration over a hook installation, with a later reinstall", () => {
  beforeEach(() => jest.useFakeTimers());
  test("safe", async () => {
    jest.useRealTimers();
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
    jest.useFakeTimers();
  });
});

describe("reports an installation between a restoration and the wait under a hook installation", () => {
  beforeEach(() => jest.useFakeTimers());
  test("unsafe", async () => {
    jest.useRealTimers();
    jest.useFakeTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("reports a wait that a later installation in its loop runs under", () => {
  test("unsafe", async () => {
    for (const _item of items) {
      // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
      await waitFor(() => true);
      jest.useFakeTimers();
    }
  });
});

describe("accepts a loop whose installation follows it", () => {
  test("safe", async () => {
    for (const _item of items) {
      // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
      await waitFor(() => true);
    }
    jest.useFakeTimers();
  });
});

describe("accepts an installation only after the wait", () => {
  test("safe", async () => {
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
    jest.useFakeTimers();
  });
});

describe("reports when a nested helper may reinstall timers after restoration", () => {
  test("unsafe", async () => {
    jest.useRealTimers();
    const installLater = () => jest.useFakeTimers();
    void installLater;
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("treats fake timers in a nested helper as possibly active", () => {
  test("unsafe", async () => {
    const installLater = () => jest.useFakeTimers();
    void installLater;
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
});

describe("does not apply a sibling suite's beforeEach", () => {
  describe("fake", () => {
    beforeEach(() => jest.useFakeTimers());
    test("driven", () => expect(true).toBe(true));
  });
  describe("real", () => {
    test("waits", async () => {
      // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
      await waitFor(() => true);
    });
  });
});

describe("resolves a namespace-imported fake-timer object", () => {
  test("unsafe", async () => {
    bt.jest.useFakeTimers();
    // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
    await waitFor(() => true);
  });
  test("driven", () => {
    bt.jest.useFakeTimers();
    bt.jest.advanceTimersByTime(50);
    // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
    expect(true).toBe(true);
  });
});
