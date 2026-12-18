// Passive regression fixture for `test-timing/no-unreasoned-timeout`,
// configured with `allowedTimeoutHelpers` naming `propertyTestTimeout` and
// `propertyTestDefaultTimeout` from "@fixture/property-testing", and
// `fixtureFactories` naming `createTestState` from "@fixture/test-state".
//
// Each `oxlint-disable-next-line` suppresses a call the rule MUST flag; if the
// rule regresses, the unused directive fails the lint run.

import * as bt from "bun:test";
import {
  beforeAll,
  describe,
  it,
  jest,
  setDefaultTimeout,
  test,
  test as check,
} from "bun:test";

import {
  propertyTestTimeout as budgetFor,
  propertyTestTimeout,
} from "@fixture/property-testing";
import * as properties from "@fixture/property-testing";
import {
  createTestState as createState,
  createTestState,
} from "@fixture/test-state";
import * as fixtures from "@fixture/test-state";

declare const budget: () => number;
declare const work: () => Promise<void>;
declare const socket: { setTimeout: (ms: number) => void };
declare const other: (title: string, fn: () => unknown, ms: number) => void;

// bun:test timeouts above the default or unreadable, and retries.
const BUDGET = 6 * 1000;
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
check("a", async () => {}, 30_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
it("b", async () => {}, BUDGET);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
beforeAll(async () => {}, budget());
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
bt.test.each([1])("c %d", async () => {}, { timeout: 60_000 });
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
check("d", async () => {}, { retry: 2 });
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
setDefaultTimeout(20_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
jest.setTimeout(10_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
test("numeric timeout", () => {}, 30_000);

// A fixture factory's beforeAll, through aliases, members and destructuring.
const state = createState({ file: import.meta.path, config: {} });
const alias = state;
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
state.beforeAll(async () => {}, 30_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
alias["beforeAll"](async () => {}, budget());
const setup = state.beforeAll;
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
setup(async () => {}, 30_000);
const { beforeAll: prepare } = alias;
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
prepare(async () => {}, 30_000);
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
fixtures.createTestState({ file: "other", config: {} }).beforeAll(
  async () => {},
  30_000,
);
const { beforeAll: direct } = createState({ file: "third", config: {} });
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
direct(async () => {}, 30_000);

// Fixture setup with default budgets, allowed helpers and reasons, and
// lookalike factories.
const accepted = createTestState({ file: import.meta.path, config: {} });
// expect-clean: test-timing/no-unreasoned-timeout
accepted.beforeAll(async () => {});
// expect-clean: test-timing/no-unreasoned-timeout
accepted.beforeAll(async () => {}, 5000);
// expect-clean: test-timing/no-unreasoned-timeout
accepted.beforeAll(async () => {}, propertyTestTimeout(30_000));
// timeout: boots the database fixture
accepted.beforeAll(async () => {}, 30_000);
export const shadowedFactory = (
  // oxlint-disable-next-line no-shadow -- a parameter shadowing the factory is the case
  createTestState: () => { beforeAll: (fn: () => unknown, ms: number) => void },
) => {
  // expect-clean: test-timing/no-unreasoned-timeout
  createTestState().beforeAll(async () => {}, 30_000);
};
const local = { beforeAll: (_fn: () => unknown, _ms: number) => {} };
// expect-clean: test-timing/no-unreasoned-timeout
local.beforeAll(async () => {}, 30_000);
const { setConfig } = accepted;
// expect-clean: test-timing/no-unreasoned-timeout
setConfig("some-key", 30_000);

// Allowed helpers count only as the configured import.
{
  // oxlint-disable-next-line no-shadow -- a local shadowing the helper is the case
  const propertyTestTimeout = () => 30_000;
  // oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
  test("lookalike helper", () => {}, propertyTestTimeout());
}
// expect-clean: test-timing/no-unreasoned-timeout
test("aliased helper", () => {}, budgetFor(30_000));
// expect-clean: test-timing/no-unreasoned-timeout
test("namespace helper", () => {}, properties.propertyTestDefaultTimeout());

// Default-sized budgets and other APIs.
// expect-clean: test-timing/no-unreasoned-timeout
test("default", async () => {}, 5000);
// expect-clean: test-timing/no-unreasoned-timeout
test("small options", async () => {}, { timeout: 1000, retry: 0 });
// expect-clean: test-timing/no-unreasoned-timeout
describe("suite", () => {});
// expect-clean: test-timing/no-unreasoned-timeout
socket.setTimeout(30_000);
// expect-clean: test-timing/no-unreasoned-timeout
other("other", async () => {}, 30_000);

// A timeout or quarantine reason at the call or its argument.
// timeout: spawns a real database cluster
test("reasoned above", async () => {}, 30_000);
test("reasoned at the argument", async () => {
  await work();
}, 30_000); // timeout: measured 12 s on the slowest runner
// quarantine: #1234
test("quarantined", async () => {}, 30_000);
// Takes a while.
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
test("untagged reason", async () => {}, 30_000);
// quarantine: soon
// oxlint-disable-next-line test-timing/no-unreasoned-timeout -- fixture
test("quarantine without an issue", async () => {}, 30_000);
