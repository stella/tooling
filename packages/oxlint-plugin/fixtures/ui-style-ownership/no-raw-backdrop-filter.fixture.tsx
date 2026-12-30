// Passive regression fixture for `no-raw-backdrop-filter/no-raw-backdrop-filter`.
// Mentioning backdrop-blur-md in a comment is allowed.

declare const cn: (...args: unknown[]) => string;
declare const extra: string;

// --- Rejected ---
export const _blur = (
  // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- expected diagnostic
  <div className="backdrop-blur-md bg-background/80" />
);

export const _variants = (
  <div
    className={cn(
      // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- sm variant
      "sm:backdrop-blur-sm",
      // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- hover variant
      "hover:backdrop-saturate-150",
      // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- arbitrary selector variant
      "[&:hover]:backdrop-blur",
      // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- leading important
      "!backdrop-blur-lg",
      // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- trailing important
      "backdrop-blur-xs!",
      // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- arbitrary property
      "[backdrop-filter:blur(8px)]",
    )}
  />
);

export const _template = (
  // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- template string
  <div className={`flex backdrop-blur-sm ${extra}`} />
);

export const _variantMap = {
  // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- variant map
  glass: "backdrop-blur-md bg-background/80",
  solid: "bg-background",
};

export const _inlineStyle = (
  // oxlint-disable-next-line no-raw-backdrop-filter/no-raw-backdrop-filter -- inline style
  <div style={{ backdropFilter: "blur(8px)" }} />
);

// --- Accepted ---
export const _none = <div className="backdrop-blur-none backdrop-saturate-none" />;
export const _supportsOnly = (
  <div className="supports-[backdrop-filter]:bg-background/90" />
);
export const _styleNone = <div style={{ backdropFilter: "none" }} />;
export const _prose = "Do not use backdrop-blur-md on solid panels.";
export const _comparison = (token: string) => token === "backdrop-blur-md";
