import { panic } from "better-result";
import type { Temporal as PolyfillTemporal } from "temporal-polyfill/full";

import {
  createDateHelpers,
  createParseTimeZoneId,
  createTodayFor,
  type DateHelpers,
  isIsoDateString,
  type TimeZoneId,
} from "./helpers.js";

// Bun >= 1.4.0 ships native globalThis.Temporal; exporting it directly avoids
// bundling temporal-polyfill and lets Bun AOT type Temporal as a built-in value.
if (typeof globalThis.Temporal === "undefined") {
  panic("@stll/time requires Bun >= 1.4.0 with native globalThis.Temporal");
}
const NativeTemporal: typeof PolyfillTemporal = globalThis.Temporal;

export { NativeTemporal as Temporal };

/** 24 hours in milliseconds. A duration, not a calendar day. */
export const DAY_IN_MS: number = 24 * 60 * 60 * 1000;

const dateHelpers: DateHelpers = createDateHelpers(NativeTemporal);
export const parsePlainDate: DateHelpers["parsePlainDate"] =
  dateHelpers.parsePlainDate;
export const parseIsoDateLocal: DateHelpers["parseIsoDateLocal"] =
  dateHelpers.parseIsoDateLocal;
export const addDays: DateHelpers["addDays"] = dateHelpers.addDays;
export { isIsoDateString };
export const parseTimeZoneId: (value: string) => TimeZoneId | null =
  createParseTimeZoneId(NativeTemporal);
export type { TimeZoneId };
export const todayFor: (
  zone: string,
  at?: PolyfillTemporal.Instant,
) => PolyfillTemporal.PlainDate = createTodayFor(NativeTemporal);
