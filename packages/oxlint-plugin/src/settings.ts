// `settings.stll` is the one settings namespace this package reads. A key
// outside the known set fails, so a misspelt `baseline` or `changedLines`
// cannot silently turn its mechanism off.

import { isRecord } from "./rule-options.ts";

const STLL_KEYS = ["changedLines", "baseline"] as const;

type StllSettings = Partial<Record<(typeof STLL_KEYS)[number], unknown>>;

/** The raw `settings.stll` entries, each left for its owner to validate. */
export const readStllSettings = (settings: unknown): StllSettings => {
  if (!isRecord(settings) || settings.stll === undefined) return {};
  const { stll } = settings;
  if (!isRecord(stll)) throw new Error("settings.stll must be an object");
  const unknown = Object.keys(stll).filter(
    (key) => !STLL_KEYS.some((known) => known === key),
  );
  if (unknown.length > 0)
    throw new Error(
      `settings.stll has unknown keys: ${unknown.join(", ")} (known: ${STLL_KEYS.join(", ")})`,
    );
  return { changedLines: stll.changedLines, baseline: stll.baseline };
};
