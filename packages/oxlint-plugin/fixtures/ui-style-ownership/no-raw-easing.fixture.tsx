// Passive regression fixture for `no-raw-easing/no-raw-easing`.
// Mentioning cubic-bezier(0.22, 1, 0.36, 1) in a comment is allowed.

declare const cn: (...args: unknown[]) => string;
declare const extra: string;

// --- Rejected ---
export const _rawEase = (
  // oxlint-disable-next-line no-raw-easing/no-raw-easing -- expected diagnostic
  <div className="transition ease-[cubic-bezier(0.22,1,0.36,1)]" />
);

export const _variants = (
  <div
    className={cn(
      // oxlint-disable-next-line no-raw-easing/no-raw-easing -- sm variant
      "sm:ease-[cubic-bezier(0.22,1,0.36,1)]",
      // oxlint-disable-next-line no-raw-easing/no-raw-easing -- hover variant
      "hover:ease-[steps(4,end)]",
      // oxlint-disable-next-line no-raw-easing/no-raw-easing -- arbitrary selector variant
      "[&:hover]:ease-[0.22,1,0.36,1]",
      // oxlint-disable-next-line no-raw-easing/no-raw-easing -- leading important
      "!ease-[cubic-bezier(0.65,0,0.35,1)]",
      // oxlint-disable-next-line no-raw-easing/no-raw-easing -- arbitrary property
      "[transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
    )}
  />
);

export const _template = (
  // oxlint-disable-next-line no-raw-easing/no-raw-easing -- template string
  <div className={`duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${extra}`} />
);

export const _variantMap = {
  // oxlint-disable-next-line no-raw-easing/no-raw-easing -- variant map
  snappy: "duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
  standard: "duration-150 ease-out",
};

export const _inlineStyle = (
  <div
    style={{
      // oxlint-disable-next-line no-raw-easing/no-raw-easing -- inline style
      transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    }}
  />
);

// --- Accepted ---
export const _named = <div className="ease-out ease-in-out ease-linear" />;
export const _token = (
  <div className="ease-(--ease-standard) ease-[var(--ease-standard)]" />
);
export const _styleToken = (
  <div style={{ transitionTimingFunction: "var(--ease-standard)" }} />
);
export const _prose = "Prefer ease-out over cubic-bezier(0.22, 1, 0.36, 1).";
export const _comparison = (value: string) =>
  value === "cubic-bezier(0.22, 1, 0.36, 1)";
