// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// Reflective writes into the state or into a copy's shared values.
import { env } from "@fixture-config/env";

const copy = { ...env };
Reflect.set(copy, "PROVIDER", "remote");
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Reflect.set(copy.FEATURE_SWITCHES, "chat", true);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Reflect.defineProperty(copy.FEATURE_SWITCHES, "chat", { value: true });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Object.defineProperty(env, "PROVIDER", { value: "remote" });
Object.assign(copy, { PROVIDER: "remote" });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Object.assign(copy.FEATURE_SWITCHES, { chat: true });
const assign = Object.assign;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
assign(Object.assign({}, env).FEATURE_SWITCHES, { chat: true });
