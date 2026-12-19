// `test-timing/no-real-time-wait` in a file that installs fake timers
// through an object rest. The rest drops the `useFakeTimers` key read beside
// it, so it does not install anything and the file's waits are reported.

import { jest } from "bun:test";

const { useFakeTimers, ...timerControls } = jest;
void useFakeTimers;
timerControls.useFakeTimers();
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await new Promise((resolve) => setTimeout(resolve, 5));
