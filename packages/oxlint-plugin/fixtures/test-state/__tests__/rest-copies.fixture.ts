// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// An object rest copy owns its top-level keys; the values stay shared.
import { env } from "@fixture-config/env";

const { ...copy } = process.env;
copy.A = "x";
const { env: { ...envCopy } } = process;
envCopy.A = "x";
const alias = process.env;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
alias.A = "x";
const { ...host } = process;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
host.env.A = "x";
const { ...settings } = env;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
settings.FEATURE_SWITCHES.chat = true;
settings.PROVIDER = "remote";
const settingsAlias = settings;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
settingsAlias.FEATURE_SWITCHES.chat = true;
settingsAlias.PROVIDER = "remote";
const { FEATURE_SWITCHES } = settings;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
FEATURE_SWITCHES.chat = true;
const { ...copyOfCopy } = settings;
copyOfCopy.PROVIDER = "remote";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
copyOfCopy.FEATURE_SWITCHES.chat = true;
