import { describe, expect, test } from "bun:test";

import { snapshotTimeZone } from "./timezone-support";

describe("snapshotTimeZone", () => {
  test("puts an unset TZ back as the zone in effect", () => {
    const env: { TZ?: string | undefined } = { TZ: undefined };
    const restore = snapshotTimeZone(env, () => "UTC");
    env.TZ = "Pacific/Auckland";
    restore();
    expect(env.TZ).toBe("UTC");
  });

  test("puts a set TZ back as it was", () => {
    const env: { TZ?: string | undefined } = { TZ: "Europe/Prague" };
    const restore = snapshotTimeZone(env, () => "UTC");
    env.TZ = "Pacific/Auckland";
    restore();
    expect(env.TZ).toBe("Europe/Prague");
  });
});
