// `test-timing/no-real-time-wait` in a file that installs fake timers through
// a destructured `jest.useFakeTimers`.

import { jest } from "bun:test";

const { useFakeTimers } = jest;
useFakeTimers();
// expect-clean: test-timing/no-real-time-wait
setTimeout(() => {}, 10);
// Bun.sleep ignores fake timers.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(10);
