import { Temporal } from "temporal-polyfill/full";

import {
  createDateHelpers,
  type DateHelpers,
  isIsoDateString,
} from "./helpers.js";

export { isIsoDateString };

const helpers: DateHelpers = createDateHelpers(Temporal);

export const parsePlainDate: DateHelpers["parsePlainDate"] =
  helpers.parsePlainDate;
export const parseIsoDateLocal: DateHelpers["parseIsoDateLocal"] =
  helpers.parseIsoDateLocal;
export const addDays: DateHelpers["addDays"] = helpers.addDays;
