// A validated configuration module: it builds `env` with t3-env.
import { createEnv } from "@t3-oss/env-core";

export const env = createEnv({});
export const read = () => env;
