// `test-timing/no-real-time-wait` with helpers/nap's unnamed export imported
// under its export name. The file spells no built-in wait, so the rule's
// prefilter must keep it by that name.

import { default as rest } from "./helpers/nap";

// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await rest(10);
