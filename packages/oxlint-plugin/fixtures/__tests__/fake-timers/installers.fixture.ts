// `no-wait-for-under-fake-timers` with fake timers installed through a
// framework method read into a local, test-kit's installer and sinon's
// default export. Returning a sinon clock restores real timers.

import { jest, test } from "bun:test";
import { useFakeTimers } from "@stll/test-kit";
import sinon from "sinon";

declare const waitFor: (check: () => boolean) => Promise<void>;

const { useFakeTimers: installJestClock } = jest;

test("a framework method read into a local", async () => {
  installJestClock();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});

test("test-kit's installer", async () => {
  useFakeTimers();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});

test("sinon through its default export", async () => {
  sinon.useFakeTimers();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});

declare const noop: () => () => void;

test("a local that may still hold an installer", async () => {
  // oxlint-disable-next-line no-useless-assignment -- fixture: an earlier value a closure could keep
  let install = jest.useFakeTimers;
  install = noop();
  install();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});

// The rest drops the `useRealTimers` key read beside it, so calling it
// through the rest is no restoration.
const { useRealTimers, ...timerControls } = jest;
void useRealTimers;

test("a restore through an object rest", async () => {
  jest.useFakeTimers();
  timerControls.useRealTimers();
  // oxlint-disable-next-line bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});

test("a returned sinon clock", async () => {
  const clock = sinon.useFakeTimers();
  clock.restore();
  // expect-clean: bun-test-hygiene/no-wait-for-under-fake-timers
  await waitFor(() => true);
});
