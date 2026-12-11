import { Result } from "better-result";
import type { Temporal as TemporalNamespace } from "temporal-polyfill/full";

export type TemporalApi = typeof TemporalNamespace;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * True when `value` has the `YYYY-MM-DD` shape. This guard does not check
 * whether the date exists; use `parsePlainDate` for calendar validation.
 */
export const isIsoDateString = (value: string): boolean =>
  ISO_DATE_PATTERN.test(value);

declare const timeZoneIdBrand: unique symbol;

/** An IANA time-zone id, spelled the way the runtime's tz database spells it. */
export type TimeZoneId = string & { readonly [timeZoneIdBrand]: true };

const FIXED_OFFSET = /^[+-]/u;

export type DateHelpers = {
  addDays: (date: Date, n: number) => Date;
  parseIsoDateLocal: (value: string) => Date | null;
  parsePlainDate: (value: string) => TemporalNamespace.PlainDate | null;
};

export const createDateHelpers = (temporal: TemporalApi): DateHelpers => {
  /** A real ISO calendar day, independent of the host timezone. */
  const parsePlainDate = (
    value: string,
  ): TemporalNamespace.PlainDate | null => {
    if (!isIsoDateString(value)) {
      return null;
    }
    return Result.try(() => temporal.PlainDate.from(value)).unwrapOr(null);
  };

  /**
   * Parse a `YYYY-MM-DD` calendar date at local midnight.
   *
   * A date-only `Date` string is UTC, which renders as the previous day west of
   * UTC. This resolves the day through Temporal in the runtime's timezone, then
   * adapts the resulting instant to `Date`. Malformed, nonexistent, and locally
   * skipped calendar days return `null`.
   */
  const parseIsoDateLocal = (value: string): Date | null => {
    const plainDate = parsePlainDate(value);
    if (plainDate === null) {
      return null;
    }

    const zonedDate = plainDate.toZonedDateTime(temporal.Now.timeZoneId());

    // A local `Date` cannot represent a calendar day a timezone skipped, such
    // as 2011-12-30 in Pacific/Apia. Keep this adapter's nullable contract while
    // `parsePlainDate` remains valid for calendar-only work in every timezone.
    if (!zonedDate.toPlainDate().equals(plainDate)) {
      return null;
    }
    return new Date(zonedDate.epochMilliseconds);
  };

  /**
   * Add `n` calendar days to `date`, DST-safe.
   *
   * Adding `n * 24 * 60 * 60 * 1000` milliseconds breaks across a DST
   * transition: the transition day is 23 or 25 hours, so a fixed 24h step
   * over- or under-shoots the intended calendar day. Temporal adds calendar
   * days in the runtime's timezone while preserving local wall-clock time.
   */
  const addDays = (date: Date, n: number): Date => {
    const zonedDate = temporal.Instant.fromEpochMilliseconds(
      date.getTime(),
    ).toZonedDateTimeISO(temporal.Now.timeZoneId());
    return new Date(zonedDate.add({ days: n }).epochMilliseconds);
  };

  return { addDays, parseIsoDateLocal, parsePlainDate };
};

export const createParseTimeZoneId = (
  temporal: TemporalApi,
): ((value: string) => TimeZoneId | null) => {
  // Builds the instant per call: `@stll/time` re-exports this module, and an
  // import-time Temporal call fails wherever the runtime's Temporal is partial.
  const zoneSpelling = (value: string): string | null =>
    Result.try(
      () =>
        temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(value)
          .timeZoneId,
    ).unwrapOr(null);

  /** Temporal knows the zone and spells it exactly this way. */
  const isTimeZoneId = (value: string): value is TimeZoneId =>
    !FIXED_OFFSET.test(value) && zoneSpelling(value) === value;

  /**
   * Read an IANA time-zone id (`Europe/Prague`, `America/New_York`, `UTC`) the
   * way the runtime's tz database spells it, or `null` when it does not know it.
   *
   * Spellings with one meaning are normalized: surrounding whitespace and letter
   * case (`europe/prague` reads as `Europe/Prague`). A fixed UTC offset
   * (`+01:00`) is refused although Temporal accepts one: it never observes
   * daylight saving time, so a stored offset would move every "today" by an
   * hour for half of the year.
   */
  return (value: string): TimeZoneId | null => {
    const candidate = value.trim();
    if (candidate === "" || FIXED_OFFSET.test(candidate)) {
      return null;
    }
    const spelling = zoneSpelling(candidate);
    return spelling !== null && isTimeZoneId(spelling) ? spelling : null;
  };
};

export const createTodayFor = (
  temporal: TemporalApi,
): ((
  zone: string,
  at?: TemporalNamespace.Instant,
) => TemporalNamespace.PlainDate) => {
  /**
   * The calendar day a person in `zone` sees at `at` (now when omitted).
   *
   * A user-facing "today" is a property of a time zone, never of the server's
   * clock: the UTC day is the previous calendar day for the first hours after
   * local midnight east of UTC, and the next one in the evening west of it. Every
   * "today", "this month" and "is it closed yet" decision takes the zone of the
   * person or organization it is shown to, and reads the day here.
   *
   * `zone` is an IANA time-zone id (`Europe/Prague`); an unknown id throws, as
   * Temporal does, because guessing a zone would move the day silently.
   */
  return (
    zone: string,
    at: TemporalNamespace.Instant = temporal.Now.instant(),
  ): TemporalNamespace.PlainDate => at.toZonedDateTimeISO(zone).toPlainDate();
};
