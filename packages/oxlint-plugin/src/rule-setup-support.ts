// Runs a rule's per-file setup the way oxlint does, for tests of options and
// prefilters.

import type { Plugin } from "@oxlint/plugins";
import path from "node:path";

import config from "../../../oxlint.config.ts";

export const REPOSITORY_ROOT = path.resolve(import.meta.dir, "../../..");

type SetUpFile = { filename: string; text: string };

/**
 * Runs `plugin`'s rule `name` setup with `options` on a file oxlint lints
 * from the repository root, and returns whether its prefilter keeps the file.
 */
export const setUpRule = (
  plugin: Plugin,
  name: string,
  options: unknown[],
  { filename, text }: SetUpFile,
): boolean => {
  const rule = plugin.rules[name];
  if (rule === undefined || !("createOnce" in rule)) {
    throw new Error(`expected a createOnce rule ${name}`);
  }
  const context = Object.create(null);
  Object.defineProperties(context, {
    cwd: { value: REPOSITORY_ROOT },
    filename: { value: filename },
    options: { value: options },
    sourceCode: { value: { text, getAllComments: () => [] } },
  });
  return rule.createOnce(context).before?.() !== false;
};

/**
 * The options the root config gives `rule` on the repository-relative
 * `file`: its top-level setting, then the last matching override, as in
 * oxlint.
 */
export const configuredOptions = (file: string, rule: string): unknown[] => {
  const optionsOf = (setting: unknown) =>
    Array.isArray(setting) ? setting.slice(1) : [];
  let options = optionsOf(config.rules?.[rule]);
  for (const override of config.overrides ?? []) {
    const setting: unknown = override.rules?.[rule];
    if (
      setting === undefined ||
      !override.files.some((pattern) => new Bun.Glob(pattern).match(file))
    )
      continue;
    options = optionsOf(setting);
  }
  return options;
};
