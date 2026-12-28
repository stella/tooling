// Passive regression fixture for `heading-owner/heading-owner`.

declare const title: string;

// A size or weight on a raw heading must be rejected.
export const _styledHeading = (
  // oxlint-disable-next-line heading-owner/heading-owner -- expected diagnostic
  <h2 className="text-xl font-semibold">{title}</h2>
);

export const _hiddenHeading = <h1 className="sr-only">{title}</h1>;

export const responsive = (compact: boolean) => (
  // oxlint-disable-next-line heading-owner/heading-owner -- variants still set the type scale
  <h4 className={compact ? "sr-only" : "md:text-base/5"}>{title}</h4>
);
export const layoutOnly = <h3 className="text-center min-w-0">{title}</h3>;
