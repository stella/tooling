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

// Bound, assigned after its declaration, and destructured through a static
// computed key or a default.
const nap = Bun.sleep.bind(Bun);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await nap(10);
// oxlint-disable-next-line prefer-const -- fixture: assigned after its declaration
let pause: (ms: number) => Promise<void>;
pause = Bun.sleep;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await pause(10);
const { ["sleep"]: snooze } = Bun;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await snooze(10);
// oxlint-disable-next-line typescript/no-useless-default-assignment -- fixture: the default is a second candidate
const { sleep: doze = Bun.sleep } = Bun;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await doze(10);

// Kept handles and locals that only share a name stay clean.
// expect-clean: test-timing/no-real-time-wait
const guard = later(fn, 10);
clearTimeout(guard);
const local = { sleep: async (_ms: number) => {} };
const { sleep: localSleep } = local;
// expect-clean: test-timing/no-real-time-wait
await localSleep(10);
// A local that may still hold a sleep is reported, whatever else it may hold.
// oxlint-disable-next-line no-useless-assignment -- fixture: an earlier value a closure could keep
let rest = Bun.sleep;
rest = localSleep;
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await rest(10);
