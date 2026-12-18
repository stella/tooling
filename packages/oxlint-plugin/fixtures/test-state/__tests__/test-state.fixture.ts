// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// A test file named like the fixture's module is not exempt.
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env.A = "x";
