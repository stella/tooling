// `test-timing/no-real-time-wait` in a file whose installer local is
// overwritten by a computed value: it may no longer install fake timers, so
// the file's waits are reported.

import { jest } from "bun:test";

let install = jest.useFakeTimers;
// oxlint-disable-next-line typescript/restrict-plus-operands -- fixture: a computed write
install += jest.useFakeTimers;
install();
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await new Promise((resolve) => setTimeout(resolve, 5));
