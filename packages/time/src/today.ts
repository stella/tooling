import { Temporal } from "temporal-polyfill/full";

import { createTodayFor } from "./helpers.js";

export const todayFor: (
  zone: string,
  at?: Temporal.Instant,
) => Temporal.PlainDate = createTodayFor(Temporal);
