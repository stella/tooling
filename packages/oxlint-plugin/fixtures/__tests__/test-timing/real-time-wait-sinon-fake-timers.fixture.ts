// `test-timing/no-real-time-wait` in a file that installs fake timers through
// sinon's default export.

import sinon from "sinon";

sinon.useFakeTimers();
// expect-clean: test-timing/no-real-time-wait
await new Promise((resolve) => setTimeout(resolve, 5));
