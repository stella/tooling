// A project's own real-timer helper, named in the `realTimerHelpers` option.
import { jest } from "bun:test";

export const backToRealTime = (): void => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
};
