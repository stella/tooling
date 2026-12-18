// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { env } from "@fixture-config/env";

const { ACCESS_GRANTS: grants } = env;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
grants.example = true;
// oxlint-disable-next-line prefer-const -- a later assignment is the case under test
let variables;
variables = process.env;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
variables.A = "x";
const assign = Object.assign;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
assign(env, {});
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Reflect.defineProperty(env, "PROVIDER", { value: "remote" });
