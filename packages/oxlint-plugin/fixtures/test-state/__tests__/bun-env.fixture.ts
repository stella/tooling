// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import bun, { env as bunEnv } from "bun";

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Bun.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
delete Bun.env.A;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
globalThis.Bun.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
bun.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
bunEnv.A = "x";
const { env: variables } = Bun;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
variables.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Object.assign(Bun.env, { A: "x" });
// expect-clean: no-direct-test-state/no-direct-test-state
export const value = Bun.env.A;
export const shadowed = (Bun: { env: Record<string, string> }) => {
  // expect-clean: no-direct-test-state/no-direct-test-state
  Bun.env.A = "x";
};
