// Linted with `temporalModules: ["@fixture/time", "./packages/oxlint-plugin/fixtures/no-wall-clock-bound-time"]`.
import { Temporal } from "@fixture/time";
import { Temporal as Polyfill } from "temporal-polyfill";

import { Temporal as Local } from "../no-wall-clock-bound-time";

declare const cooldownUntil: number;

// oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
expect(cooldownUntil).toBeGreaterThan(Temporal.Now.instant().epochMilliseconds);
// oxlint-disable-next-line no-wall-clock-bound/no-wall-clock-bound -- fixture
expect(cooldownUntil).toBeGreaterThan(Local.Now.instant().epochMilliseconds);
// The option replaces the default list.
// expect-clean: no-wall-clock-bound/no-wall-clock-bound
expect(cooldownUntil).toBeGreaterThan(Polyfill.Now.instant().epochMilliseconds);
