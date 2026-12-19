// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { env } from "../config/env";

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
for (process.env.A of ["changed"]);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
for (env.PROVIDER in { remote: true });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
for ([process.env.A] of [["changed"]]);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
for ({ a: env.PROVIDER } of [{ a: "remote" }]);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
for ([process.env.A] in { changed: true });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
for ({ a: env.PROVIDER } in { changed: true });
// expect-clean: no-direct-test-state/no-direct-test-state
for (const value of ["changed"]) void value;
// expect-clean: no-direct-test-state/no-direct-test-state
for (const key in { changed: true }) void key;
