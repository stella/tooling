// Passive regression fixture for `no-dropped-fake-timers`: each
// `oxlint-disable-next-line` suppresses a call the rule MUST flag.

import * as bt from "bun:test";
import { jest, jest as clock, vi as bunVi } from "bun:test";
import { restoreRealTimers } from "@stll/test-kit";
import { vi } from "vitest";

// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
jest.useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
clock.clearAllTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
bt.jest.useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
vi.useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers, typescript/no-unnecessary-condition -- the optional call is the case under test
jest?.useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
bunVi.useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
bunVi.clearAllTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers, typescript/dot-notation -- the computed key is the case under test
bt.vi["clearAllTimers"]();

const { useRealTimers } = jest;
const dropAll = vi.clearAllTimers;
const dropBound = vi.useRealTimers.bind(vi);
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
dropBound();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
dropAll();

// A local that may still hold a dropping method, and a pre-bound call.
declare const keepTimers: () => () => void;
// oxlint-disable-next-line no-useless-assignment -- fixture: an earlier value a closure could keep
let drop = jest.useRealTimers;
drop = keepTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
drop();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
jest.useRealTimers.bind(jest, 0)();
declare const dropArgs: [];
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
vi.clearAllTimers.bind(vi, ...dropArgs)();

declare const page: { clock: { clearAllTimers: () => void } };
const scheduler = { useRealTimers: () => undefined };

// expect-clean: no-dropped-fake-timers/no-dropped-fake-timers
restoreRealTimers();
jest.useFakeTimers();
jest.runOnlyPendingTimers();
scheduler.useRealTimers();
page.clock.clearAllTimers();

// A parameter named like the framework object is a local.
// oxlint-disable-next-line no-shadow -- the shadowing parameter is the case under test
const local = (jest: { useRealTimers: () => void }) => {
  // expect-clean: no-dropped-fake-timers/no-dropped-fake-timers
  jest.useRealTimers();
};
void local;
