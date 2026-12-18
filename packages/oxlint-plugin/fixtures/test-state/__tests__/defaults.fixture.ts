// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { env } from "@fixture-config/env";

const configure = (environment = process.env) => {
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  environment["DATABASE_URL"] = "x";
};
function viaBun(environment = Bun.env) {
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  environment.A = "x";
}
const destructured = ({ environment = process.env } = {}) => {
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  environment.A = "x";
};
const [listed = process.env] = [];
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
listed.A = "x";
const { nested: { env: deep } = process } = {};
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
deep.A = "x";
const reassigned = (environment: Record<string, string>) => {
  environment = process.env;
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  environment.A = "x";
};
// oxlint-disable-next-line prefer-const -- a later assignment is the case under test
let later;
({ env: later } = process);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
later.A = "x";
const host = (owner = process) => {
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  owner.env.A = "x";
};
const parsed = (config = env) => {
  // oxlint-disable-next-line no-direct-test-state/no-direct-test-state
  config.USE_MOCKS = true;
};
void [configure, viaBun, destructured, reassigned, host, parsed];
