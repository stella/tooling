// Passive regression fixture for `test-timing/no-real-time-wait`, configured
// with `sleepModules` naming `sleep` from the package "@fixture/sleep" and
// from the file helpers/sleep.ts.
//
// Each `oxlint-disable-next-line` suppresses a wait the rule MUST flag; if the
// rule regresses, the unused directive fails the lint run.

import { setTimeout as delay } from "node:timers/promises";
import { scheduler } from "node:timers/promises";
import * as timers from "node:timers/promises";
import { setTimeout as unprefixedDelay } from "timers/promises";
import * as unprefixedTimers from "timers/promises";

import { sleep as bunSleep } from "bun";

import { sleep } from "@fixture/sleep";
import { fakeTimers, wait } from "@stll/test-kit";

import { sleep as helperSleep } from "./helpers/sleep";
import { sleep as localSleep } from "./local-sleep";

declare const page: { waitForTimeout: (ms: number) => Promise<void> };
declare const frame: { waitForTimeout: (ms: number) => Promise<void> };

// Global timers whose handle is discarded.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
setTimeout(() => {}, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
setInterval(() => {}, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
globalThis.setTimeout(() => {}, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
window.setInterval(() => {}, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
self.setTimeout(() => {}, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
void setTimeout(() => {}, 10);

// Bun, timers/promises and configured sleeps.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
Bun.sleepSync(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await bunSleep(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await delay(10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await timers.setTimeout(100);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await timers.setInterval(100).next();
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await unprefixedDelay(10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await unprefixedTimers.setTimeout(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await sleep(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await helperSleep(5);
const nestedDelay = delay;
const waitLater = () => {
  // oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
  void nestedDelay(10);
};
void waitLater;

// scheduler.wait from the timer promises modules, not scheduler.yield.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await scheduler.wait(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await timers.scheduler.wait(5);
// expect-clean: test-timing/no-real-time-wait
await scheduler.yield();

// Playwright waitForTimeout on any receiver.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await page.waitForTimeout(500);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await frame.waitForTimeout(10);

// Promises settled from the global setTimeout: a helper built this way is
// reported once, at its promise.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await new Promise((resolve) => setTimeout(resolve, 5));
const sleepFor = (ms: number) =>
  // oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
  new Promise<void>((resolve) => {
    // expect-clean: test-timing/no-real-time-wait
    globalThis.setTimeout(() => resolve(), ms);
  });
void sleepFor;

// Timers that are not waits, other APIs and locally shadowed names.
// expect-clean: test-timing/no-real-time-wait
const handle = setTimeout(() => undefined, 5);
clearTimeout(handle);
// expect-clean: test-timing/no-real-time-wait
const ticker = setInterval(() => undefined, 5);
clearInterval(ticker);
// expect-clean: test-timing/no-real-time-wait
await wait(() => true, { timeout: 100 });
// expect-clean: test-timing/no-real-time-wait
fakeTimers.advanceBy(10);
// expect-clean: test-timing/no-real-time-wait
queueMicrotask(() => {});
// expect-clean: test-timing/no-real-time-wait
await Promise.resolve();
// expect-clean: test-timing/no-real-time-wait
await new Promise<void>((resolve) => {
  queueMicrotask(resolve);
});
// expect-clean: test-timing/no-real-time-wait
await localSleep(5);
{
  const Bun = { sleep: async (_ms: number) => undefined };
  // expect-clean: test-timing/no-real-time-wait
  await Bun.sleep(5);
}
{
  const setTimeout = (fn: () => void) => fn();
  // expect-clean: test-timing/no-real-time-wait
  setTimeout(() => undefined);
  // expect-clean: test-timing/no-real-time-wait
  await new Promise<void>((resolve) => setTimeout(resolve));
}
const timerHost = { setTimeout: () => undefined };
// expect-clean: test-timing/no-real-time-wait
timerHost.setTimeout();

// A stated real-time reason on the line or directly above.
// real-time: the helper under test is the sleep itself
// expect-clean: test-timing/no-real-time-wait
await Bun.sleep(5);
await Bun.sleep(5); // real-time: pacing is what this test measures
// real-time: the stream's pacing is the behaviour under test
const stream = new ReadableStream({
  pull: async () => {
    // oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
    await Bun.sleep(2);
  },
});
void stream;

// An untagged, empty, wordless, mislabelled or detached reason.
// Give the worker time to finish.
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(5);
// real-time:
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(5);
// real-time: x
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(5);
// note real-time: pacing under test
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(5);
// real-time: the sleep under test

// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await Bun.sleep(5);
