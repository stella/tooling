// `test-timing/no-real-time-wait` through aliases, destructuring, the global
// object and `promisify`.
//
// Each `oxlint-disable-next-line` suppresses a wait the rule MUST flag; if the
// rule regresses, the unused directive fails the lint run.

import * as timers from "node:timers/promises";
import { promisify } from "node:util";
import util from "node:util";

declare const fn: () => void;

// Bun's sleeps, destructured, aliased or read off the global object.
const { sleep } = Bun;
const sleepAlias = Bun.sleep;
const { sleepSync: block } = globalThis.Bun;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await sleep(10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await sleepAlias(10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
block(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await globalThis.Bun.sleep(10);

// The global timers, aliased or destructured.
const timeout = setTimeout;
const { setTimeout: later } = globalThis;
const { setInterval: every } = global;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await new Promise((resolve) => timeout(resolve, 10));
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
later(fn, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
every(fn, 10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
global.setTimeout(fn, 10);

// timers/promises through a destructured namespace import.
const { setTimeout: delay, scheduler } = timers;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await delay(10);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await scheduler.wait(10);

// `promisify(setTimeout)` resolves through timers/promises.
const wait = promisify(setTimeout);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await wait(50);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await util.promisify(setTimeout)(50);

// Kept handles and locals that only share a name stay clean.
// expect-clean: test-timing/no-real-time-wait
const guard = later(fn, 10);
clearTimeout(guard);
const local = { sleep: async (_ms: number) => {} };
const { sleep: localSleep } = local;
// expect-clean: test-timing/no-real-time-wait
await localSleep(10);
