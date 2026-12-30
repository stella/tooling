// Passive regression fixture for `text-scale/text-scale`.
// Mentioning text-[13px] in a comment is allowed.

declare const cn: (...args: unknown[]) => string;
declare const extra: string;

// --- Rejected ---
export const _px = (
  // oxlint-disable-next-line text-scale/text-scale -- expected diagnostic
  <span className="text-[13px] font-medium" />
);

export const _variants = (
  <span
    className={cn(
      // oxlint-disable-next-line text-scale/text-scale -- sm variant with rem
      "sm:text-[0.8125rem]",
      // oxlint-disable-next-line text-scale/text-scale -- hover variant with em
      "hover:text-[1.1em]",
      // oxlint-disable-next-line text-scale/text-scale -- arbitrary selector with line-height
      "[&:hover]:text-[11px]/4",
      // oxlint-disable-next-line text-scale/text-scale -- leading important
      "!text-[9px]",
      // oxlint-disable-next-line text-scale/text-scale -- trailing important
      "text-[0.625rem]!",
    )}
  />
);

export const _template = (
  // oxlint-disable-next-line text-scale/text-scale -- template string
  <span className={`font-normal text-[10px] ${extra}`} />
);

export const _variantMap = {
  // oxlint-disable-next-line text-scale/text-scale -- variant map
  compact: "text-[11px] leading-tight",
  normal: "text-sm",
};

// --- Accepted ---
export const _named = <span className="text-xs sm:text-sm text-base" />;
export const _colourAndToken = (
  <span className="text-[#1c1917] text-[rgb(0_0_0)] text-[var(--font-size-body)] text-(--font-size-body) text-[color:var(--foreground)]" />
);
export const _prose = "Replace text-[13px] with text-sm across panels.";
export const _comparison = (token: string) => token === "text-[13px]";
