import { describe, expect, test } from "bun:test";

import { hasCapitalsClass, withoutCapitals } from "./css-capitals.ts";
import { classBaseName } from "./markup.ts";
import { appearanceTokens } from "./plain-button-placement-only.ts";

describe("ownership of utility classes", () => {
  test("removes positive tracking only for the capitalised variant", () => {
    for (const prefix of [
      "",
      "sm:",
      "hover:focus:",
      "[&:hover]:",
      "supports-[overflow:clip]:",
    ]) {
      for (const utility of [
        "uppercase",
        "!uppercase",
        "[text-transform:_uppercase]",
        "[text-transform:uppercase]!",
      ]) {
        const keep = `${prefix}tracking-tight md:tracking-wider px-3`;
        const classes = `${prefix}${utility} ${prefix}tracking-widest ${keep}`;
        expect(hasCapitalsClass(classes)).toBe(true);
        const clean = withoutCapitals(classes);
        expect(clean).toBe(keep);
        expect(hasCapitalsClass(clean)).toBe(false);
        expect(withoutCapitals(clean)).toBe(clean);
      }
    }
  });

  test("separates a variant from a property or escaped utility", () => {
    expect(classBaseName("md:[&:hover]:[color:var(--text)]")).toBe(
      "[color:var(--text)]",
    );
    expect(hasCapitalsClass("custom\\:uppercase")).toBe(false);
    expect(hasCapitalsClass("[&:hover]:capitalize")).toBe(false);
  });

  test("distinguishes placement from appearance under arbitrary selectors", () => {
    expect(
      appearanceTokens(
        "[&:hover]:-mt-1 sm:w-[calc(100%-2rem)] sm:bg-muted [&:focus]:[color:red]",
      ),
    ).toEqual(["sm:bg-muted", "[&:focus]:[color:red]"]);
  });
});
