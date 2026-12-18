// `bun-test-hygiene/no-disabled-tests` with
// `{ strict: { envGates: ["FIXTURE_RUN_DATABASE_TESTS"] } }` (set for this
// file in the root oxlint config): only a describe block disabled by a
// condition on that variable is accepted, with or without a reason.

import { describe, test } from "bun:test";

declare const noop: () => void;

// the computed form of an environment read
const runDatabaseTests = process.env["FIXTURE_RUN_DATABASE_TESTS"] === "true";
const otherFlag = process.env.FIXTURE_OTHER_FLAG === "true";
const databaseUrl = process.env.FIXTURE_DATABASE_URL;
const truthyConst = true;

// expect-clean: bun-test-hygiene/no-disabled-tests
describe.skipIf(!runDatabaseTests)("allowed skipIf", noop);
// expect-clean: bun-test-hygiene/no-disabled-tests
describe.skipIf(!process.env.FIXTURE_RUN_DATABASE_TESTS)("allowed direct read", noop);
if (!runDatabaseTests) {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  describe.skip("allowed branch skip", noop);
}
if (!databaseUrl || !runDatabaseTests) {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  describe.skip("allowed combined condition", noop);
}
// expect-clean: bun-test-hygiene/no-disabled-tests
describe.skipIf(!(databaseUrl && runDatabaseTests))("allowed negated conjunction", noop);
// expect-clean: bun-test-hygiene/no-disabled-tests
describe.skipIf(!runDatabaseTests && otherFlag)("allowed gated conjunct", noop);
// expect-clean: bun-test-hygiene/no-disabled-tests
describe.skipIf(process.env.FIXTURE_RUN_DATABASE_TESTS === undefined)("allowed undefined", noop);
// expect-clean: bun-test-hygiene/no-disabled-tests
describe.skipIf(process.env.FIXTURE_RUN_DATABASE_TESTS !== "true")("allowed inequality", noop);
// expect-clean: bun-test-hygiene/no-disabled-tests
// oxlint-disable-next-line no-extra-boolean-cast -- the Boolean form is the case under test
describe.skipIf(!Boolean(process.env.FIXTURE_RUN_DATABASE_TESTS))("allowed Boolean", noop);
if (runDatabaseTests) {
  noop();
} else {
  // expect-clean: bun-test-hygiene/no-disabled-tests
  describe.skip("allowed else branch of a run condition", noop);
}

// Conditions that can skip while the gate is set are reported.
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(runDatabaseTests)("skips while the gate is set", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(process.env.FIXTURE_RUN_DATABASE_TESTS || true)("gate or a literal", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(process.env.FIXTURE_RUN_DATABASE_TESTS ?? 1)("nullish fallback", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(!runDatabaseTests || truthyConst)("gate or a constant", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests, no-self-compare -- the self comparison is the case under test
describe.skipIf(process.env.FIXTURE_RUN_DATABASE_TESTS === process.env.FIXTURE_RUN_DATABASE_TESTS)("gate compared with itself", noop);
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(process.env.FIXTURE_RUN_DATABASE_TESTS !== 1)("gate compared with a number", noop);
if (!runDatabaseTests) {
  noop();
} else {
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skip("else branch of a skip condition", noop);
}
if (runDatabaseTests) {
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skip("consequent of a run condition", noop);
}

// A local or a parameter named `process` is not the environment.
export const shadowedByLocal = () => {
  const process: { env: Record<string, string | undefined> } = { env: {} };
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skipIf(!process.env.FIXTURE_RUN_DATABASE_TESTS)("local process", noop);
};
export const shadowedByParameter = (process: {
  env: Record<string, string | undefined>;
}) => {
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skipIf(!process.env.FIXTURE_RUN_DATABASE_TESTS)("parameter process", noop);
};

// A destructured binding is not the value it was destructured from.
// oxlint-disable-next-line typescript/unbound-method -- the destructured method is the case under test
const { toString } = !process.env.FIXTURE_RUN_DATABASE_TESTS;
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(toString)("destructured binding", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.skipIf(!runDatabaseTests)("disallowed test skipIf", noop);
if (!otherFlag) {
  // oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
  describe.skip("disallowed other-flag skip", noop);
}
// A reason does not exempt a skip in a strict suite.
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
test.todo("disallowed todo");
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.todoIf(!runDatabaseTests)("disallowed describe todoIf", noop);
