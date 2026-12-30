// Passive regression fixture for `no-adhoc-loader/no-adhoc-loader`.
// Mentioning animate-spin or LoaderIcon in a comment is allowed.

declare const cn: (...args: unknown[]) => string;
declare const extra: string;
declare const LoaderIcon: (props: { className?: string }) => unknown;
declare const Loader2Icon: () => unknown;
declare const Loader2: () => unknown;
declare const LoaderCircle: () => unknown;
declare const LoaderPinwheel: () => unknown;
declare const Loader: (props: { label: string }) => unknown;
declare const Skeleton: (props: { className?: string }) => unknown;

// --- Rejected ---
export const _icon = (
  // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- lucide spinner icon
  <Loader2Icon />
);

export const _lucideBareNames = (
  <>
    {/* oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- lucide bare Loader2 */}
    <Loader2 />
    {/* oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- lucide bare LoaderCircle */}
    <LoaderCircle />
    {/* oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- lucide bare LoaderPinwheel */}
    <LoaderPinwheel />
  </>
);

export const _iconWithSpin = (
  // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- lucide spinner icon
  <LoaderIcon
    // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- animate-spin utility
    className="animate-spin"
  />
);

export const _variants = (
  <div
    className={cn(
      // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- sm variant
      "sm:animate-spin",
      // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- hover variant
      "hover:animate-pulse",
      // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- arbitrary selector
      "[&:hover]:animate-spin",
      // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- leading important
      "!animate-pulse",
      // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- trailing important
      "animate-spin!",
    )}
  />
);

export const _template = (
  // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- template string
  <div className={`size-4 animate-spin ${extra}`} />
);

export const _variantMap = {
  // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- variant map
  busy: "size-4 animate-spin",
  idle: "size-4",
};

export const _progressbar = (
  // oxlint-disable-next-line no-adhoc-loader/no-adhoc-loader -- hand-rolled progressbar
  <div role="progressbar" />
);

// --- Accepted ---
export const _shared = <Loader label="Loading" />;
export const _skeleton = <Skeleton className="h-4 w-1/3" />;
export const _prose = "Use Loader instead of animate-spin or animate-pulse.";
export const _comparison = (token: string) => token === "animate-spin";
export const _search = (markup: string) => markup.includes("animate-spin");
