// `test-timing/no-real-time-wait` with a pause helper that is helpers/nap's
// unnamed export, listed by module and export in the fixture options. The
// file spells neither that export's name nor a built-in wait, so the rule's
// prefilter must keep it by the import alone.

import rest from "./helpers/nap";

// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await rest(10);
