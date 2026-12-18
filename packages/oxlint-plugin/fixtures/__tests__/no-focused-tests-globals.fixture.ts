// A suite that uses the test globals a preload provides, without importing
// them: a name the file neither declares nor imports counts as a test
// function. This file never names the test module, so the rules must not
// depend on its import to run.

const noop = () => undefined;

// oxlint-disable-next-line bun-test-hygiene/no-focused-tests
test.only("focused global test", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skip("skipped global block", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xit("x-prefixed global it", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xtest("x-prefixed global test", noop);

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
xdescribe("x-prefixed global block", noop);

const pendingCase = xit;
// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
pendingCase("aliased x-prefixed global it", noop);

// expect-clean: bun-test-hygiene/no-focused-tests
test("plain global test", noop);
