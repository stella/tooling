import { panic } from "better-result";

// `bun test` runs in UTC while `TZ` is unset, but once a test has assigned
// `TZ`, deleting it again moves Date to the host's zone. `TZ` is therefore
// read as the zone in effect when unset, and restored by assigning that zone.
export const TZ = "TZ";

/** `process.env[key]`, with an unset `TZ` read as the zone in effect. */
export const effectiveEnvValue = (key: string): string | undefined =>
  key === TZ
    ? (process.env[key] ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
    : process.env[key];

/** Puts `key` back to the value it has now. */
export const envRestorer = (key: string): (() => void) => {
  const value = effectiveEnvValue(key);
  if (value !== undefined) {
    return () => {
      process.env[key] = value;
    };
  }
  return () => {
    if (!Reflect.deleteProperty(process.env, key)) {
      panic(`Could not restore environment key ${key}`);
    }
  };
};
