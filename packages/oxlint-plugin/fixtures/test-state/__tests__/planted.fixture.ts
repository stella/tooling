import { env } from "@fixture-config/env";

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
process.env.FIXTURE_TEST_STATE_KEY = "test";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
env.PROVIDER = "remote";
// expect-clean: no-direct-test-state/no-direct-test-state
const provider = env.PROVIDER;
void provider;
