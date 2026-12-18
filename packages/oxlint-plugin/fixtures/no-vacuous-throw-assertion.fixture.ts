// Passive regression fixture for `no-vacuous-throw-assertion`.
//
// Each `oxlint-disable-next-line` suppresses an assertion the rule MUST flag;
// if the rule regresses, the unused directive fails the lint run.

type Matchers = {
  not: Matchers;
  rejects: Matchers;
  resolves: Matchers;
  toThrow: (expected?: unknown) => void;
  toThrowError: (expected?: unknown) => void;
};

declare const expect: (value: unknown) => Matchers;
declare const parse: (input: string) => unknown;
declare const load: () => Promise<unknown>;
declare const policy: { toThrow: () => void };
declare const bad: string;
declare const good: string;

// --- async callbacks: the matcher awaits the returned promise ---
// Measured on the pinned Bun: `toThrow(TypeError)` on an async callback fails
// when the callback rejects with a RangeError or returns normally, as it does
// for a synchronous callback (see no-vacuous-throw-assertion.test.ts). A
// named matcher discriminates; only the unnamed form is vacuous.

// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
// oxlint-disable-next-line require-await -- an async callback without await is the case under test
expect(async () => parse(bad)).toThrow("invalid identifier");
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
// oxlint-disable-next-line require-await, prefer-arrow-callback -- an async function expression is the case under test
expect(async function () { parse(bad); }).toThrowError(TypeError);
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
// oxlint-disable-next-line require-await -- an async callback without await is the case under test
expect(async () => parse(good)).not.toThrow();
// oxlint-disable-next-line no-vacuous-throw-assertion/no-vacuous-throw-assertion, require-await -- an async callback without await is the case under test
expect(async () => parse(bad)).toThrow();
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(() => { void load(); }).toThrow("invalid identifier");

// --- unnamed errors, synchronous and through promise chains ---

// oxlint-disable-next-line no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(() => parse(bad)).toThrow();
// oxlint-disable-next-line no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(() => parse(bad)).toThrowError();
// oxlint-disable-next-line no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(load()).rejects.toThrow();
// oxlint-disable-next-line no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(load()).resolves.toThrowError();

// --- named errors, negation, and unrelated methods ---

// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(() => parse(bad)).toThrow("invalid identifier");
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(() => parse(bad)).toThrow(/invalid/u);
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(load()).rejects.toThrow(TypeError);
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(() => parse(good)).not.toThrow();
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
expect(load()).resolves.not.toThrowError();
// expect-clean: no-vacuous-throw-assertion/no-vacuous-throw-assertion
policy.toThrow();
