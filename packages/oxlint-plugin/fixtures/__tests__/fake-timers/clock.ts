// A project's own clock helpers, named in the `fakeTimerInstallers` and
// `realTimerHelpers` options.
import { jest } from "bun:test";

export const backToRealTime = (): void => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
};

export const toFakeTime = (): void => {
  jest.useFakeTimers();
};
