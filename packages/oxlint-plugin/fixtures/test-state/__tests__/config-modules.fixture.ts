// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// Every validated configuration object a configuration module exports is
// guarded; its functions and a module that builds none are not.
import { storageMode, envBase } from "@fixture-config/env-base";
import { envBaseServerSchema } from "@fixture-config/env-base-schema";
import { envConverter } from "@fixture-config/env-converter";
import { envWorker as worker } from "../config/env-worker.js";

// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
envBase.STORAGE_MODE = "off";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Object.assign(envBase, { LAYOUT: "compact" });
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
worker.JOBS_MODE = undefined;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
Reflect.set(envConverter, "A", "x");
const mode = storageMode();
void mode;
// expect-clean: no-direct-test-state/no-direct-test-state
envBaseServerSchema.A = "number";
