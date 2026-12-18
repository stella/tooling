// `bun-test-hygiene/no-disabled-tests` with
// `{ strict: { envGates: ["FIXTURE_RUN_DATABASE_TESTS"] } }`: an imported
// `process` is not trusted as the environment, so no skip is accepted.

import { describe } from "bun:test";
import process from "node:process";

declare const noop: () => void;

// oxlint-disable-next-line bun-test-hygiene/no-disabled-tests
describe.skipIf(!process.env.FIXTURE_RUN_DATABASE_TESTS)("imported process", noop);
