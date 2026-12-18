// `test-timing/no-real-time-wait` in a file that scopes fake timers with
// `useFakeTimers()` from @stll/test-kit.

import { useFakeTimers } from "@stll/test-kit";

using timers = useFakeTimers();
void timers;
// expect-clean: test-timing/no-real-time-wait
await new Promise((resolve) => setTimeout(resolve, 5));
// expect-clean: test-timing/no-real-time-wait
globalThis.setInterval(() => {}, 10);
