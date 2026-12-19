// A preload runs before any module reads the environment.

// expect-clean: no-direct-test-state/no-direct-test-state
process.env.A = "x";
// expect-clean: no-direct-test-state/no-direct-test-state
Bun.env.B = "y";
