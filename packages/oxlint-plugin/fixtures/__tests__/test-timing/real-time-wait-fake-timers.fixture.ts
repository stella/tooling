// `test-timing/no-real-time-wait` in a file that installs fake timers through
// an aliased `bun:test` `jest`, configured with
// `sleepModules: [{ module: "@fixture/sleep", name: "sleep" }]`. The test
// advances the clock for every wait built on the global `setTimeout`; Bun's
// own sleeps still run on the real clock.

import { jest as clock } from "bun:test";

import { sleep } from "@fixture/sleep";

clock.useFakeTimers();
// expect-clean: test-timing/no-real-time-wait
const pending = sleep(1000);
void pending;
// expect-clean: test-timing/no-real-time-wait
await new Promise((resolve) => setTimeout(resolve, 5));
// expect-clean: test-timing/no-real-time-wait
setTimeout(() => {}, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(5);
