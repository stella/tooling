// Passive regression fixture for `bun-test-hygiene`.
//
// Each `oxlint-disable-next-line` suppresses a case the rule MUST flag; if the
// rule regresses, the unused directive fails the fixture harness. A blank line
// separates each case description from a disabled-test case, because a
// comment directly above a `.skip` counts as its reason.

import * as bt from "bun:test";
import {
  describe,
  expect,
  expect as assertThat,
  it,
  test as check,
  test,
  xdescribe,
  xit,
  xtest,
} from "bun:test";

import { CHECK } from "./skip-constants.ts";

declare const local: { only: (title: string, fn: () => void) => void };
declare const config: { only: boolean };
declare const obj: { only: unknown; skip: unknown };
declare const store: { skip: (step: string) => void };
declare const legs: readonly { skip: string | null }[];
declare const flag: string | undefined;
const noop = () => undefined;
const table = [[1], [2]];
const enabled = flag !== undefined;

// --- no-focused-tests ---

// named import
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
test.only("focused test", noop);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
it.only("focused it", noop);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
describe.only("focused block", noop);
// computed member
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests, typescript/dot-notation -- the computed form is the case under test
test["only"]("computed focus", noop);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests, typescript/dot-notation -- the computed form is the case under test
test[`only`]("computed template focus", noop);
// aliased import
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
check.only("aliased focus", noop);
// namespace import
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
bt.test.only("namespace focus", noop);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests, typescript/dot-notation -- the computed form is the case under test
bt.describe["only"]("namespace computed focus", noop);
// chained after a modifier call, and before `.each`
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
test.if(true).only("conditional focus", noop);
// focus reference retained after a modifier call
const enabledTest = test.if(true);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
enabledTest.only("aliased conditional focus", noop);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
test.only.each(table)("focused table %d", noop);
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
test.concurrent.only("concurrent focus", noop);
// focus reference assigned for later use
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
const focused = test.only;
focused("aliased focus reference", noop);
// focus reference passed through another expression
// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
[test.only][0]("array focus reference", noop);
// an `.only` property of an ordinary object is not a focus
// expect-clean: bun-test-hygiene/no-focused-tests
local.only("not a test function", noop);
// expect-clean: bun-test-hygiene/no-focused-tests
if (config.only) noop();
// expect-clean: bun-test-hygiene/no-focused-tests, typescript/dot-notation
// oxlint-disable-next-line typescript/dot-notation -- the computed form is the case under test
void obj["only"];
// expect-clean: bun-test-hygiene/no-focused-tests
void CHECK.only;
// expect-clean: bun-test-hygiene/no-focused-tests
test("plain test", noop);
// expect-clean: bun-test-hygiene/no-focused-tests
test.if(enabled)("conditional registration", noop);

// --- no-disabled-tests ---

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.skip("skipped test", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
it.todo("todo it");

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skip("skipped block", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xtest("x-prefixed test", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xit("x-prefixed it", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xdescribe("x-prefixed block", noop);

// oxlint-disable-next-line typescript/no-unnecessary-condition, no-constant-condition -- the literal condition is the case under test
if (true) {
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skip("branch of a literal condition", noop);
}

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests, no-unused-expressions, typescript/no-unnecessary-condition, no-constant-condition -- literal conditional expression fixture
1 ? xdescribe("suite", noop) : describe("suite", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests, no-unused-expressions, typescript/no-unnecessary-condition, no-constant-binary-expression -- literal logical expression fixture
!0 && xtest("case", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.skipIf(true)("literal skipIf", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.todoIf(`always`)("literal todoIf", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.skipIf()("skipIf without a condition", noop);

if (enabled) {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  xit("case", noop);
}

// expect-clean: bun-test-hygiene/no-disabled-tests, no-unused-expressions
// oxlint-disable-next-line no-unused-expressions -- conditional expression fixture
enabled ? xdescribe("suite", noop) : describe("suite", noop);

// expect-clean: bun-test-hygiene/no-disabled-tests, no-unused-expressions
// oxlint-disable-next-line no-unused-expressions -- logical expression fixture
enabled && xtest("case", noop);

// expect-clean: bun-test-hygiene/no-disabled-tests
test.skipIf(!enabled)("non-literal skipIf", noop);

// expect-clean: bun-test-hygiene/no-disabled-tests
describe.todoIf(flag === "off")("non-literal todoIf", noop);

// expect-clean: bun-test-hygiene/no-disabled-tests
const gated = test.skipIf(!enabled);
gated("aliased non-literal skipIf", noop);

if (!enabled) {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  describe.skip("branch of a non-literal condition", noop);
} else {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  test.todo("else branch of a non-literal condition");
}

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
bt.it.skip("namespace skip", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests, typescript/dot-notation -- the computed form is the case under test
bt.describe["skip"]("namespace computed skip", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
check.skip("aliased skip", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests, typescript/dot-notation -- the computed form is the case under test
check["todo"]("aliased computed todo");

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.skip.each(table)("skipped table %d", noop);

// disabling references remain detectable after they lose registration identity

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
const disabled = test.skip;
disabled("aliased disabled reference", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
const conditionallyDisabled = test.skipIf(true);
conditionallyDisabled("aliased conditional disabled reference", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
void [test.skip][0];
const gatedSuite = describe.if(enabled);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
gatedSuite.skip("aliased gated suite skip", noop);

// `.skip` and `.todo` of ordinary objects are not test modifiers
// expect-clean: bun-test-hygiene/no-disabled-tests, typescript/dot-notation
// oxlint-disable-next-line typescript/dot-notation -- the computed form is the case under test
void obj["skip"];
// expect-clean: bun-test-hygiene/no-disabled-tests
void [CHECK.skip, CHECK.todo];
// expect-clean: bun-test-hygiene/no-disabled-tests
store.skip("planning");
for (const leg of legs) {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  test.skipIf(leg.skip !== null)("leg", noop);
}

// The external service is unavailable in this fixture environment.
// expect-clean: bun-test-hygiene/no-disabled-tests
const explainedDisabled = test.skip;
explainedDisabled("explained aliased disabled reference", noop);
// The feature flag documents why this conditional registration is disabled.
// expect-clean: bun-test-hygiene/no-disabled-tests
const explainedConditional = test.skipIf(true);
explainedConditional("explained conditional disabled reference", noop);
// These retained references model a documented compatibility hold.
// expect-clean: bun-test-hygiene/no-disabled-tests
void [test.skip][0];
// This property is retained until the fixture protocol is upgraded.
// expect-clean: bun-test-hygiene/no-disabled-tests, typescript/dot-notation
// oxlint-disable-next-line typescript/dot-notation -- the computed form is the case under test
void obj["skip"];

// Waits on the upstream parser fix; re-enable when it lands.
// expect-clean: bun-test-hygiene/no-disabled-tests
test.skip("skip with a reason above", noop);
// expect-clean: bun-test-hygiene/no-disabled-tests
test.todo("todo with a reason on the same line"); // needs a fixture corpus
// expect-clean: bun-test-hygiene/no-disabled-tests
test.skipIf(flag === "off")("conditional skip", noop); // disabled when the service is off
// expect-clean: bun-test-hygiene/no-disabled-tests
test.todoIf(flag === "off")("conditional todo", noop); // pending while the service is off

// a disabled registration in a branch, beside the real one with its title
if (flag === undefined) {
  // The suite needs the optional integration configured.
  // expect-clean: bun-test-hygiene/no-disabled-tests, bun-test-hygiene/no-identical-title
  describe.skip("branch suite", noop);
} else {
  // expect-clean: bun-test-hygiene/no-disabled-tests, bun-test-hygiene/no-identical-title
  describe("branch suite", noop);
}

// a conditional expression arm
// expect-clean: bun-test-hygiene/no-disabled-tests
const _armed = flag ? test.skip("arm", noop) : undefined;

describe("block with a branch", () => {
  if (flag === undefined) {
    return;
  }

  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  test.skip("inside a block, not a branch", noop);
});

// --- no-identical-title ---

describe("first block", () => {
  test("same title", noop);
  // oxlint-disable-next-line bun-test-hygiene/no-identical-title
  test("same title", noop);
  // oxlint-disable-next-line bun-test-hygiene/no-identical-title
  it(`same title`, noop);
  // a block may share a test's title
  // expect-clean: bun-test-hygiene/no-identical-title
  describe("same title", noop);
  // `.each` titles are format strings
  test.each(table)("row %d", noop);
  // expect-clean: bun-test-hygiene/no-identical-title
  test.each(table)("row %d", noop);
});

describe("second block", () => {
  // the same title in another block
  // expect-clean: bun-test-hygiene/no-identical-title
  test("same title", noop);
});

// oxlint-disable-next-line bun-test-hygiene/no-identical-title
describe("first block", noop);

describe("aliased duplicates", () => {
  check("same", noop);
  // oxlint-disable-next-line bun-test-hygiene/no-identical-title
  check(`same`, noop);
});

describe("namespace duplicates", () => {
  bt.test("same", noop);
  // oxlint-disable-next-line bun-test-hygiene/no-identical-title
  bt.test("same", noop);
});

declare const dynamicTitle: string;
describe("dynamic titles", () => {
  test(dynamicTitle, noop);
  // expect-clean: bun-test-hygiene/no-identical-title
  test(dynamicTitle, noop);
});

// --- no-forced-database-drop ---
declare const fixtureDatabaseName: string;
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _forcedDrop = `DROP DATABASE "${fixtureDatabaseName}" WITH (FORCE)`;
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _normalDrop = "DROP DATABASE IF EXISTS fixture";
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _plainForcedDrop = "DROP DATABASE fixture WITH (FORCE)";
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _lowerCaseForcedDrop = `drop database "${fixtureDatabaseName}" with /* option */ (force)`;
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _batchForcedDrop = "SELECT 1; DROP DATABASE IF EXISTS fixture WITH (FORCE)";
// decoded JavaScript escapes
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _escapedForcedDrop = "\u0044ROP DATABASE fixture WITH (\u0046ORCE)";
// a quote inside a SQL comment cannot hide a forced drop
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _commentQuote = '/* " */ DROP DATABASE "fixture" WITH (FORCE)';
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _commentApostrophe = "/* don't */ DROP DATABASE fixture WITH (FORCE); SELECT 'ok'";
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _nestedComment = '/* outer /* " */ still comment */ DROP DATABASE fixture WITH (FORCE)';
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _lineComment = "-- ' comment\nDROP DATABASE fixture WITH (FORCE)";
// FORCE without WITH
// oxlint-disable-next-line bun-test-hygiene/no-forced-database-drop -- Fixture exercises rejected database teardown.
const _forcedWithoutWith = "DROP DATABASE fixture (FORCE)";
// dollar quoting and quoted strings keep SQL-looking data out of executable code
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _dollarQuoted = "SELECT $$ value; DROP DATABASE fixture (FORCE) $$";
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _taggedDollarQuoted = "SELECT $tag$ value; DROP DATABASE fixture (FORCE) $tag$";
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _escapedString = "SELECT E'value\\'; DROP DATABASE fixture (FORCE)'";
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _quotedString = "SELECT 'value; DROP DATABASE fixture (FORCE)'";
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _quotedWithForce = "SELECT 'value; DROP DATABASE fixture WITH (FORCE)'";
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _interpolatedNormalDrop = `DROP DATABASE "${fixtureDatabaseName}"`;
// expect-clean: bun-test-hygiene/no-forced-database-drop
const _unrelatedForce = "ALTER TABLE fixture FORCE ROW LEVEL SECURITY";

// --- no-promise-matchers ---

declare const pending: Promise<number>;
declare const playwrightExpect: (value: unknown) => {
  rejects: { toThrow: () => Promise<void> };
};

// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers
await expect(pending).rejects.toThrow("boom");
// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers
await expect(pending).resolves.toBe(1);
// aliased import
// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers
await assertThat(pending).resolves.toBe(1);
// namespace member
// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers
await bt.expect(pending).rejects.toBeInstanceOf(Error);
// computed member
// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers, typescript/dot-notation -- the computed form is the case under test
await expect(pending)["rejects"].toBeInstanceOf(Error);
// a negation before the promise matcher
// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers
await expect(pending).not.rejects.toThrow("boom");
// oxlint-disable-next-line bun-test-hygiene/no-promise-matchers
await expect(pending).not.resolves.toBe(2);
// an awaited value
// expect-clean: bun-test-hygiene/no-promise-matchers
const _awaited = async () => expect(await pending).toBe(1);
// a framework whose `expect` is not from `bun:test`
// expect-clean: bun-test-hygiene/no-promise-matchers
const _playwright = playwrightExpect(pending).rejects.toThrow();
