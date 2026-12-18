// A second preload, listed like the runner's bunfig lists it.

// expect-clean: no-direct-test-state/no-direct-test-state
process.env.A = "x";
// expect-clean: no-direct-test-state/no-direct-test-state
Bun.env.B = "y";
