import { Temporal } from "temporal-polyfill/full";

import { createParseTimeZoneId, type TimeZoneId } from "./helpers.js";

export type { TimeZoneId };

export const parseTimeZoneId: (value: string) => TimeZoneId | null =
  createParseTimeZoneId(Temporal);
