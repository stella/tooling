// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

import { env as config } from "@fixture-config/env";
import * as api from "@fixture-config/env";

const alias = config;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
alias.PROVIDER = "remote";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
delete api.env.API_KEY;
const { env: dynamic } = await import("@fixture-config/env");
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
dynamic.USE_MOCKS = true;
const loaded = await import("@fixture-config/env");
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
loaded.env.USE_MOCKS = true;
const { env: destructured } = api;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
destructured.USE_MOCKS = true;
