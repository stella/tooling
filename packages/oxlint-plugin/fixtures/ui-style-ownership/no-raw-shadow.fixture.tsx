// Passive regression fixture for `no-raw-shadow/no-raw-shadow`.
// Mentioning shadow-[0_2px_8px_black] in a comment is allowed.

declare const cn: (...args: unknown[]) => string;
declare const extra: string;

// --- Rejected ---
export const _raw = (
  // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- expected diagnostic
  <div className="shadow-[0_4px_12px_rgba(0,0,0,0.12)]" />
);

export const _variants = (
  <div
    className={cn(
      // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- sm variant
      "sm:shadow-[0_1px_2px_black]",
      // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- hover variant
      "hover:drop-shadow-[0_2px_4px_black]",
      // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- arbitrary selector variant
      "[&:hover]:shadow-[0_4px_8px_black]",
      // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- leading important
      "!shadow-[0_2px_4px_black]",
      // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- arbitrary property
      "[box-shadow:0_1px_3px_black]",
    )}
  />
);

export const _template = (
  // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- template string
  <div className={`rounded-lg shadow-[0_1px_3px_black] ${extra}`} />
);

export const _variantMap = {
  // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- variant map
  raised: "shadow-[0_4px_12px_rgba(0,0,0,0.12)]",
  flat: "shadow-none",
};

export const _inlineStyle = (
  // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- inline style
  <div style={{ boxShadow: "0 4px 12px rgba(0, 0, 0, 0.12)" }} />
);

// oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- quoted style key
export const quotedStyle = { "boxShadow": "0 1px 2px black" };
// oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- computed string style key
export const computedStyle = { ["boxShadow"]: "0 1px 2px black" };
// oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- static template style key
export const templateStyle = { [`boxShadow`]: "0 1px 2px black" };

// --- Accepted ---
export const dynamicStyle = (boxShadow: string) => ({
  [boxShadow]: "0 1px 2px black",
  [`${boxShadow}Suffix`]: "0 1px 2px black",
});
export const _named = <div className="shadow-sm drop-shadow-md shadow-none" />;
export const _token = (
  <div className="shadow-(--elevation-card) shadow-[var(--elevation-card)] shadow-[color:var(--shadow-color)] shadow-[var(--shadow-a),var(--shadow-b)] drop-shadow-[var(--elevation-sm)]" />
);
export const _styleToken = (
  <div style={{ boxShadow: "var(--elevation-card), var(--elevation-ring)" }} />
);
export const _mixedTokensAndLengths = (
  // oxlint-disable-next-line no-raw-shadow/no-raw-shadow -- mixed length and token stays flagged
  <div className="shadow-[var(--shadow-a),_0_2px_4px_black]" />
);
export const _styleNone = <div style={{ boxShadow: "none" }} />;
export const _cssNoneImportant = ".page { box-shadow: none !important; }";
export const _prose = "Avoid shadow-[0_4px_12px_black] and pick a scale step.";
export const _comparison = (token: string) =>
  token === "shadow-[0_4px_12px_black]";
