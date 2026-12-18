import type { Plugin } from "@oxlint/plugins";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import bunTestHygiene from "./bun-test-hygiene.ts";
import {
  configuredOptions,
  REPOSITORY_ROOT,
  setUpRule,
} from "./rule-setup-support.ts";
import testTiming from "./test-timing.ts";

const FIXTURES = "packages/oxlint-plugin/fixtures";

// Plugins whose rules skip files in `before` by the names they match with.
const PLUGINS: ReadonlyMap<string, Plugin> = new Map([
  ["bun-test-hygiene", bunTestHygiene],
  ["test-timing", testTiming],
]);

const DIRECTIVE = new RegExp(
  `oxlint-disable[\\w-]*\\s+[^\\n]*?\\b(${[...PLUGINS.keys()].join("|")})/([a-z-]+)`,
  "gu",
);

// A prefilter skips a file before any visitor runs, so a missed name hides
// every case in it. Each fixture is as small as the forms it covers, and
// every fixture with a case a rule must flag passes that rule's prefilter
// with the options the root config gives it there.
test("every fixture with a flagged case passes its rule's prefilter", () => {
  const checked = [
    ...new Bun.Glob("**/*.fixture.ts").scanSync(
      path.join(REPOSITORY_ROOT, FIXTURES),
    ),
  ]
    .toSorted((left, right) => left.localeCompare(right))
    .flatMap((name) => {
      const file = `${FIXTURES}/${name}`;
      const text = readFileSync(path.join(REPOSITORY_ROOT, file), "utf8");
      const rules = new Set(
        [...text.matchAll(DIRECTIVE)].map(
          ([, plugin, rule]) => `${plugin}/${rule}`,
        ),
      );
      return [...rules].map((id) => {
        const [plugin = "", rule = ""] = id.split("/");
        const owner = PLUGINS.get(plugin);
        if (owner === undefined) throw new Error(`no plugin ${plugin}`);
        return {
          file,
          plugin,
          rule: id,
          kept: setUpRule(owner, rule, configuredOptions(file, id), {
            filename: path.join(REPOSITORY_ROOT, file),
            text,
          }),
        };
      });
    });
  expect(new Set(checked.map(({ plugin }) => plugin))).toEqual(
    new Set(PLUGINS.keys()),
  );
  expect(checked.length).toBeGreaterThan(20);
  expect(checked.filter((entry) => !entry.kept)).toEqual([]);
});
