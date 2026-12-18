import { createEnv } from "@t3-oss/env-core";

export const envBase = createEnv({});
export const storageMode = () => envBase.STORAGE_MODE;
