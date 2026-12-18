// `test-timing/no-real-time-wait` in a file that installs fake timers through
// a helper named in `fakeTimerInstallers`.

import { installClock } from "@fixture/clock";

installClock();
// expect-clean: test-timing/no-real-time-wait
await new Promise((resolve) => setTimeout(resolve, 5));
// expect-clean: test-timing/no-real-time-wait
setInterval(() => {}, 10);
