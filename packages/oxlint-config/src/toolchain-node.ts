import { lt, maxSatisfying, subset, valid, validRange } from "semver";

import type { ArchivePins } from "./archive-pins";

const numericComponent = "(?:0|[1-9]\\d*)";
const policyPattern = new RegExp(`^${numericComponent}\\.x$`);
const selectorPattern = new RegExp(
  `^(${numericComponent})(?:\\.(?:x|${numericComponent}(?:\\.${numericComponent})?))?$`,
);

/** A Node policy selects the complete stable release series of one major. */
export const nodePolicyValid = (value: string) =>
  policyPattern.test(value) && validRange(value) !== null;

/** Static selectors may narrow that series, but cannot float across majors. */
export const nodeSelectorMatches = (value: unknown, policy: string) => {
  if (!nodePolicyValid(policy) || typeof value !== "string") return false;
  const major = selectorPattern.exec(value)?.[1];
  return (
    major !== undefined &&
    major === policy.slice(0, -2) &&
    validRange(value) !== null
  );
};

/** Engines must support every stable release in the approved major series. */
export const nodeSupportRangeMatches = (policy: string, range: string) => {
  if (!nodePolicyValid(policy)) return false;
  try {
    return subset(policy, range);
  } catch {
    return false;
  }
};

// Archive keys are the reviewed releases. Numeric ordering keeps the result
// independent of insertion order, and a newer repository pin never goes back.
export const cloudNodeRelease = (
  policy: { node: string; nodeArchiveSha256: ArchivePins },
  selected?: string,
) => {
  const latest = maxSatisfying(
    Object.keys(policy.nodeArchiveSha256),
    policy.node,
  );
  if (latest === null)
    throw new Error(`No shared Node archive pins for ${policy.node}`);
  if (selected === undefined) return latest;
  if (
    valid(selected) !== selected ||
    !nodeSelectorMatches(selected, policy.node)
  )
    throw new Error(
      "cloud requires a tracked exact .node-version within the shared Node series",
    );
  return lt(selected, latest) ? latest : selected;
};
