// `test-timing/no-polling-loop` in a file whose only wait is
// `scheduler.wait`, so the rule's prefilter must keep it.

import { scheduler } from "node:timers/promises";

declare const ready: () => boolean;

// oxlint-disable-next-line test-timing/no-polling-loop -- fixture
while (!ready()) await scheduler.wait(10);
