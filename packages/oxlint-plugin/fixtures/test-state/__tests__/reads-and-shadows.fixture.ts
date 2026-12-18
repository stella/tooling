// `no-direct-test-state` accepts reads, fixture calls, unrelated objects and
// shadowed names.
import { env } from "@fixture-config/env";

declare const state: {
  setEnv: (key: string, value: string) => void;
  setConfig: (key: string, value: string) => void;
};

// expect-clean: no-direct-test-state/no-direct-test-state
const value = process.env.A;
const copy = { ...env };
copy.PROVIDER = "remote";
state.setEnv("A", "x");
state.setConfig("PROVIDER", "remote");
const local = { env: { A: "" } };
local.env.A = "x";
const shadowed = (process: { env: Record<string, string> }) => {
  process.env.A = "x";
};
// oxlint-disable-next-line no-shadow -- a parameter named like the import is the case under test
const other = (env: Record<string, string>) => {
  env.PROVIDER = "remote";
};
void [value, shadowed, other];
