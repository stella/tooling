import { afterEach, beforeEach } from "bun:test";

type Environment = { TZ?: string | undefined };

/** The zone Date uses now. */
export const zoneInEffect = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Reads `env.TZ` now and returns what puts it back. `bun test` runs in UTC
 * while `TZ` is unset, but once `TZ` has been assigned, deleting it or
 * assigning "" moves Date to the host's zone. An unset `TZ` is therefore put
 * back as the zone in effect when it was read.
 */
export const snapshotTimeZone = (
  env: Environment,
  currentZone: () => string,
): (() => void) => {
  const zone = env.TZ ?? currentZone();
  return () => {
    env.TZ = zone;
  };
};

/** Restores `process.env.TZ` after every test in the calling file. */
export const restoreTimeZoneAfterEachTest = (): void => {
  let restore: (() => void) | undefined;
  beforeEach(() => {
    restore = snapshotTimeZone(process.env, zoneInEffect);
  });
  afterEach(() => {
    restore?.();
  });
};
