// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { env } from "@fixture-config/env";

declare const input: { value: string } & string[];

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Object.assign(env, { PROVIDER: "remote" });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Object.defineProperty(process.env, "A", { value: "x" });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Reflect.set(env, "USE_MOCKS", true);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Reflect.deleteProperty(process.env, "A");
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
({ value: process.env.A } = input);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
[env.PROVIDER] = input;
