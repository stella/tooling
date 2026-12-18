// `test-timing/no-real-time-wait` with a `sleepModules` entry configured by
// path: every import that resolves to that file counts, however it is spelled;
// a helper of the same name elsewhere does not.

import { sleep as viaOutput } from "./helpers/sleep.js";
import { sleep as viaParent } from "../test-timing/helpers/sleep.ts";
import { sleep as elsewhere } from "./other/helpers/sleep";

// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await viaParent(5);
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await viaOutput(5);
// expect-clean: test-timing/no-real-time-wait
await elsewhere(5);
