// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import proc, { env as imported } from "node:process";

const p = process;
const { env: variables } = p;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
variables.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
proc.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
imported.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state, typescript/dot-notation -- the computed key is the case under test
globalThis.process["env"].A = "x";
