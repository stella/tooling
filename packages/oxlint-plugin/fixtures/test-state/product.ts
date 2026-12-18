// Neither a test nor a test helper.

// expect-clean: no-direct-test-state/no-direct-test-state
process.env.A = "x";
// expect-clean: no-direct-test-state/no-direct-test-state
Bun.env.B = "y";
