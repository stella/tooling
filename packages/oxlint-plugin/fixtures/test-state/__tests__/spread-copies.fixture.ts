// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// Object spreads and `Object.assign` results are copies.
import { env } from "@fixture-config/env";

const copy = { ...env };
copy.PROVIDER = "remote";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
copy.FEATURE_SWITCHES.chat = true;
const assigned = Object.assign({}, env);
assigned.PROVIDER = "remote";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
assigned.FEATURE_SWITCHES.chat = true;
const held = { settings: env };
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
held.settings.PROVIDER = "remote";
held.other = "x";
