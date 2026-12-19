import { expect as assert } from "bun:test";
import { performance as hooks } from "node:perf_hooks";
import { setTimeout as timerDelay } from "node:timers/promises";

import { delay, sleep } from "@stll/test-kit";
import { Temporal as Unlisted } from "@fixture/time";
import { Temporal } from "temporal-polyfill";

declare const closed: { promise: Promise<void> };
declare const reservation: Promise<void>;
declare const sleeping: { promise: Promise<void> };
declare const statementTimeoutMs: number;
declare const idleTimeoutS: number;
declare const lockTimeoutMs: number;
declare const extract: (text: string) => void;
declare const text: string;
declare const run: () => void;
declare const data: { recordedAt: string; expiresAt: string };
declare const cooldownUntil: number;
declare const issuedAt: number;
declare const count: number;

const inheritedMatcherNames = () => {
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(text).toString();
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  // oxlint-disable-next-line no-unused-expressions -- fixture
  expect(text).constructor;
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(text).hasOwnProperty("x");

  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = performance.now();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = performance.now() - started;
  // Only ordering matchers check a measured time.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(elapsed).toString();
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(elapsed).constructor();
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(elapsed).hasOwnProperty("x");
};

const directMeasurement = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = performance.now();
  extract(text);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(performance.now() - started).toBeLessThan(2000);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(performance.now() - started).not.toBeGreaterThan(2000);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  assert(performance.now() - started).toBeCloseTo(10);
};

const boundMeasurement = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const t0 = Date.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = Date.now() - t0;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(20_000);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).not.toBeGreaterThanOrEqual(1000);
};

const twoTimestampMeasurement = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const start = performance.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const end = performance.now();
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(end - start).toBeLessThan(20_000);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect((end - start) * 1e-3).toBeLessThan(2);

  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const dateStart = Date.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const dateEnd = Date.now();
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(dateEnd - dateStart).toBeLessThan(20_000);
};

const relativeMeasurements = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const baselineStart = performance.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const baselineElapsed = performance.now() - baselineStart;
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = performance.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = performance.now() - started;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(baselineElapsed * 2);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed / 1000).toBeLessThan(1);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(Math.round(elapsed)).toBeLessThan(5);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(Math.min(baselineElapsed * 2, 1000));
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(baselineElapsed + 1000);
  const BASELINE_FACTOR = 3;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(BASELINE_FACTOR * baselineElapsed);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeWithin(baselineElapsed, 1000);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeWithin(baselineElapsed, elapsed);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).not.toBeWithin(baselineElapsed, elapsed);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeCloseTo(baselineElapsed, 2);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(baselineElapsed - 1000);
  const relativeBound = baselineElapsed * 2;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeLessThan(relativeBound);
  // An unknown matcher is not an ordering matcher.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(elapsed).toUseCustomBound(baselineElapsed);

  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const smallStart = performance.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const small = performance.now();
  const smallElapsed = small - smallStart;
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const largeStart = performance.now();
  run();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const large = performance.now();
  const largeElapsed = large - largeStart;
  // Two instants scaled by a constant compare no elapsed time.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(large).toBeLessThan(small * 10);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(largeElapsed).toBeLessThan(smallElapsed * 10);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed).toBeWithin(smallElapsed, largeElapsed);
};

const otherClocks = () => {
  const nanoseconds = Bun.nanoseconds() - 0;
  // A single clock read against a constant measures nothing.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(nanoseconds).toBeGreaterThan(1);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(process.hrtime.bigint() - 0n).toBeWithin(0n, 10n);

  const nanoStart = Bun.nanoseconds();
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(Bun.nanoseconds() - nanoStart).toBeLessThan(1e9);
  const hrStart = process.hrtime.bigint();
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(process.hrtime.bigint() - hrStart).toBeLessThan(10n);
};

const nonReferenceIdentifierCollisions = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = performance.now();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = performance.now() - started;
  const result = { elapsed: 1 };

  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(result.elapsed).toBe(1);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect({ elapsed: 1 }).toEqual(result);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  // oxlint-disable-next-line typescript/dot-notation -- fixture verifies a string-key lookup
  expect(result["elapsed"]).toBe(1);
  // Equality matchers do not bound a measured time.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(result[elapsed]).toBeUndefined();
};

// expect-clean: no-wall-clock-bound/no-wall-clock-bound
expect(statementTimeoutMs).toBeLessThanOrEqual((idleTimeoutS * 1000) / 2);
// expect-clean: no-wall-clock-bound/no-wall-clock-bound
expect(lockTimeoutMs).toBeLessThanOrEqual(statementTimeoutMs);

const races = async () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = Date.now();
  // A clock read in a matcher that is not an ordering one.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(elapsed).race(1);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, test-timing/no-real-time-wait -- fixture
  await Promise.race([closed.promise, Bun.sleep(200)]);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  await Promise.race([
    closed.promise,
    // oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
    new Promise((resolve) => setTimeout(resolve, 200)),
  ]);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, test-timing/no-real-time-wait -- fixture
  await Promise.race([closed.promise, timerDelay(200)]);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  await Promise.race([closed.promise, sleep(200)]);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  await Promise.race([closed.promise, delay(200)]);
  // oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
  const timeout = Bun.sleep(200);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  await Promise.race([closed.promise, timeout]);
  // oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
  const setTimeoutPromise = new Promise((resolve) => setTimeout(resolve, 200));
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  await Promise.race([closed.promise, setTimeoutPromise]);
  const boundDelay = timerDelay.bind(null);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  await Promise.race([closed.promise, boundDelay(200)]);
  const nonTimerPromise = closed.promise;
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  await Promise.race([sleeping.promise, reservation, nonTimerPromise]);
};

const matcherArguments = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const start = Date.now();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = Date.now() - start;
  const limit = 1000;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(1000).toBeGreaterThan(elapsed);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(limit).not.toBeLessThan(Date.now() - start);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(Promise.resolve(1000)).resolves.toBeGreaterThan(elapsed);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(Promise.reject(1000)).rejects.toBeGreaterThan(elapsed);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(limit).toBeGreaterThan(500);
};

const nodeGlobalObject = () => {
  const started = global.Date.now();
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(global.Date.now() - started).toBeLessThan(100);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  globalThis.expect(global.Date.now() - started).toBeLessThan(100);
  const { expect: check } = globalThis;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  check(global.Date.now() - started).toBeLessThan(100);
};

const clockAliases = () => {
  // oxlint-disable-next-line typescript/unbound-method -- fixture: a destructured clock reader
  const { now: read } = globalThis.performance;
  const started = read();
  const elapsed = read() - started;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed / 1000).toBeLessThan(1);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(hooks.now() - started).toBeLessThan(100);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect.soft(Temporal.Now.instant().epochMilliseconds - started).toBeLessThan(
    100,
  );
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(Math.max(elapsed, 1)).toBeLessThan(5);
};

const booleanComparisons = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = Date.now();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const elapsed = Date.now() - started;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(elapsed < 100).toBe(true);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(count < 100).toBe(true);
};

const storedDates = () => {
  const NINETY_DAYS = 90 * 86_400_000;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(Date.now() - Date.parse(data.recordedAt)).toBeLessThan(NINETY_DAYS);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(Date.now()).toBeLessThan(Date.parse(data.recordedAt) + NINETY_DAYS);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(Date.parse(data.expiresAt) - Date.parse(data.recordedAt)).toBeGreaterThan(0);
};

const afterNow = () => {
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound, no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(cooldownUntil).toBeGreaterThan(Date.now());
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(cooldownUntil).toBeGreaterThan(Temporal.Now.instant().epochMilliseconds);
  // A Temporal from a module outside `temporalModules` is not the clock.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(cooldownUntil).toBeGreaterThan(Unlisted.Now.instant().epochMilliseconds);
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const before = Date.now();
  // An instant captured before the work is the deterministic form.
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(issuedAt).toBeGreaterThanOrEqual(before);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  expect(cooldownUntil).toBeLessThan(Date.now());
};

const ratios = () => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = performance.now();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const first = performance.now() - started;
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const second = performance.now() - started;
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  const slowdown = second / first;
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  const perItem = first / 1000;
  return [slowdown, perItem];
};

const measured = async (work: () => Promise<void>) => {
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  const started = performance.now();
  await work();
  // oxlint-disable-next-line no-wall-clock-in-tests/no-wall-clock-in-tests -- fixture
  return { statements: 3, elapsedMs: performance.now() - started };
};

const elapsedProperties = async () => {
  const result = await measured(() => reservation);
  // oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
  expect(result.elapsedMs).toBeLessThan(1500);
  // expect-clean: no-wall-clock-bound/no-wall-clock-bound
  expect(result.statements).toBeLessThanOrEqual(15);
};

void directMeasurement;
void inheritedMatcherNames;
void boundMeasurement;
void twoTimestampMeasurement;
void relativeMeasurements;
void otherClocks;
void nonReferenceIdentifierCollisions;
void races;
void matcherArguments;
void nodeGlobalObject;
void clockAliases;
void booleanComparisons;
void storedDates;
void afterNow;
void ratios;
void elapsedProperties;
