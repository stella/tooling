// A test helper writes the same process state as the tests calling it.

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Bun.env.B = "y";
const read = process.env.A;
void read;
