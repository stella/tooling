// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env["A"] = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
delete process.env.A;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state, typescript/no-unnecessary-condition -- the deleted key is the case under test
process.env.A ??= "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env.A++;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env = {};
