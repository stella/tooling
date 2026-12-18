// Passive regression fixture for `test-timing/no-polling-loop`, configured
// with `sleepModules: [{ module: "@fixture/sleep", name: "sleep" }]`.
//
// Each `oxlint-disable-next-line` suppresses a loop the rule MUST flag; if the
// rule regresses, the unused directive fails the lint run.

import { act, act as flush } from "react";

import { sleep } from "@fixture/sleep";

declare const done: () => boolean;
declare const ready: () => boolean;
declare const failed: () => boolean;
declare const admit: (work: () => Promise<number>) => Promise<boolean>;
declare const seen: { value: boolean };
declare const pending: unknown[];
declare const items: { done: boolean; ready: boolean }[];
declare const action: { intervals: number };
declare const work: { next: () => Promise<void> };
declare const event: { next: () => Promise<void> };
declare const queue: {
  push: (task: () => Promise<void>) => void;
  drain: () => Promise<void>;
};
declare const callbacks: (() => Promise<void>)[];
declare const kind: string;
declare const failure: Error;
declare const deadline: number;
declare const clock: { now: () => number };
declare const LIMIT: number;
declare const attempts: number;

// Loops that wait on the clock until a predicate holds.
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
for (let i = 0; i < 100 && !done(); i++) await sleep(5);
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (true) {
  if (ready()) break;
  await Bun.sleep(10);
}
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (!seen.value) await new Promise((r) => setImmediate(r));
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
do {
  await Promise.resolve();
} while (pending.length > 0);

// Waits followed into helpers and callbacks of the same file.
const tick = async () => {
  await sleep(0);
};
async function settle() {
  await tick();
}
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (!done()) await settle();
export const pollThroughAct = async () => {
  // oxlint-disable-next-line test-timing/no-polling-loop -- fixture
  for (let i = 0; i < 50; i++) {
    if (done()) return;
    await act(async () => {
      await sleep(5);
    });
  }
};

// Fixed-count flushes, waits on the work, and stated reasons.
// expect-clean: test-timing/no-polling-loop
for (let i = 0; i < 3; i++) await Promise.resolve();
// expect-clean: test-timing/no-polling-loop
for (let i = 0; i < items.length; i += 1) await Bun.sleep(1);
// expect-clean: test-timing/no-polling-loop
for (let i = 0; i < action.intervals; i++) await Bun.sleep(1);
// expect-clean: test-timing/no-polling-loop
for (let i = 0; i < LIMIT + 2; i++) {
  if (!(await admit(async () => await Promise.resolve(i)))) break;
}
// expect-clean: test-timing/no-polling-loop
while (!done()) await work.next();
// expect-clean: test-timing/no-polling-loop
for (const item of items) {
  if (item.done) break;
  await Bun.sleep(1);
}
// expect-clean: test-timing/no-polling-loop
while (!done()) {
  queue.push(async () => {
    if (ready()) return;
  });
  await queue.drain();
}
// real-time: the poller's own interval is under test
while (!done()) await Bun.sleep(10);

// Only exits that target the observed loop turn a flush into polling.
// expect-clean: test-timing/no-polling-loop
for (let i = 0; i < 3; i++) {
  for (const item of items) {
    if (item.ready) break;
  }
  switch (kind) {
    case "ready":
      if (ready()) break;
  }
  local: {
    if (ready()) break local;
  }
  await Promise.resolve();
}
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
outer: for (let i = 0; i < 3; i++) {
  for (const item of items) {
    if (item.ready) break outer;
  }
  await Promise.resolve();
}
export const returnFromInnerLoop = async () => {
  // oxlint-disable-next-line test-timing/no-polling-loop -- fixture
  for (let i = 0; i < 3; i++) {
    for (const item of items) {
      if (item.ready) return;
    }
    await Promise.resolve();
  }
};
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
for (let i = 0; i < 3; i++) {
  if (failed()) throw failure;
  await Promise.resolve();
}

// Dormant functions do not wait; reached helpers and callbacks do.
// expect-clean: test-timing/no-polling-loop
while (!done()) {
  const dormant = async () => {
    await Bun.sleep(5);
  };
  void dormant;
  await work.next();
}
const nap = async () => {
  await Bun.sleep(5);
};
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (!done()) await nap();
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (!done()) await flush(nap);
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (!done())
  await (async () => {
    await Bun.sleep(5);
  })();
// expect-clean: test-timing/no-polling-loop
while (!done()) {
  callbacks.push(nap);
  await event.next();
}
// expect-clean: test-timing/no-polling-loop
while (!done()) {
  await Promise.resolve(nap);
  await event.next();
}
// expect-clean: test-timing/no-polling-loop
while (!done()) {
  // oxlint-disable-next-line no-shadow -- a local shadowing `act` is the case
  const act = async (fn: () => Promise<void>) => fn;
  await act(nap);
}

// A deadline or an unadvanced counter is a predicate, not a pass count.
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (clock.now() < deadline) await Bun.sleep(10);
// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (attempts < 5) await Bun.sleep(10);
