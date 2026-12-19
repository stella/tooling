import type { Plugin } from "@oxlint/plugins";
import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import manifest from "../package.json";
import * as sets from "./index.ts";
import { placeSpecifier } from "./no-internal-module-mock.ts";

const PACKAGE = "@stll/oxlint-plugin/";

// Each exported plugin set and its rule set name the same rules: every rule
// of the listed plugins, and nothing else.
describe("plugin sets", () => {
  const names = Object.keys(sets).flatMap((name) => {
    const set = name.match(/^(\w+)PluginSpecifiers$/u)?.[1];
    return set === undefined ? [] : [set];
  });

  test.each(names)("%s: rules match plugin specifiers", async (set) => {
    const specifiers: unknown = Reflect.get(sets, `${set}PluginSpecifiers`);
    const rules: unknown = Reflect.get(sets, `${set}Rules`);
    if (!Array.isArray(specifiers) || typeof rules !== "object" || !rules)
      throw new Error(`${set} has no plugin and rule sets`);
    const provided = await Promise.all(
      specifiers.map(async (specifier: unknown) => {
        if (typeof specifier !== "string" || !specifier.startsWith(PACKAGE))
          throw new Error(`${String(specifier)} is no plugin of this package`);
        const entry = specifier.slice(PACKAGE.length);
        expect(Reflect.get(manifest.exports, `./${entry}`)).toMatchObject({
          bun: `./dist/${entry}.mjs`,
        });
        const plugin: Plugin = (await import(`./${entry}.ts`)).default;
        return Object.keys(plugin.rules).map(
          (rule) => `${plugin.meta?.name}/${rule}`,
        );
      }),
    );
    expect(provided.flat().toSorted()).toEqual(Object.keys(rules).toSorted());
  });

  test("the test-state set carries no-internal-module-mock", () => {
    expect(sets.testStatePluginSpecifiers).toContain(
      sets.noInternalModuleMockPluginSpecifier,
    );
    expect(sets.testStateRules).toHaveProperty(
      "no-internal-module-mock/no-internal-module-mock",
      "error",
    );
  });
});

const scratch = realpathSync(
  mkdtempSync(path.join(tmpdir(), "no-internal-module-mock-")),
);
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("placeSpecifier", () => {
  // A workspace with a hoisted install, an isolated store and a workspace
  // link, linted from a nested test directory.
  const directory = (relative: string) => {
    const full = path.join(scratch, relative);
    mkdirSync(full, { recursive: true });
    return full;
  };
  directory("node_modules/hoisted");
  directory("node_modules/@scope/hoisted");
  symlinkSync(
    directory("node_modules/.store/isolated@1.0.0/node_modules/isolated"),
    path.join(scratch, "node_modules/isolated"),
  );
  symlinkSync(
    directory("packages/shared"),
    path.join(scratch, "node_modules/shared"),
  );
  // A broken link and a link loop in the app's own install, over packages
  // the root installs.
  symlinkSync(
    path.join(scratch, "packages/missing"),
    path.join(directory("packages/app/node_modules"), "hoisted"),
  );
  symlinkSync(
    path.join(scratch, "packages/app/node_modules/isolated"),
    path.join(scratch, "packages/app/node_modules/isolated"),
  );
  const tests = directory("packages/app/src/__tests__");
  const rootTests = directory("src/__tests__");

  test("installed packages and builtins are external", () => {
    expect(
      [
        "hoisted",
        "hoisted/sub/path",
        "@scope/hoisted",
        "isolated",
        "node:fs",
        "fs/promises",
        "bun:sqlite",
        "bun",
      ].map((specifier) => placeSpecifier(specifier, rootTests)),
    ).toEqual(Array.from({ length: 8 }, () => "external"));
  });

  test("paths and linked workspace packages are workspace modules", () => {
    expect(
      ["./x", "../x", ".", "..", "/abs/x", "shared", "shared/sub"].map(
        (specifier) => placeSpecifier(specifier, tests),
      ),
    ).toEqual(Array.from({ length: 7 }, () => "workspace"));
  });

  test("anything else is unplaced, never external", () => {
    expect(
      [
        "absent",
        "@/alias",
        "~/alias",
        "#internal",
        "@scope",
        "hoisted/../../x",
        "hoisted//x",
        "shared\\..\\hoisted",
        "hoisted\0",
      ].map((specifier) => placeSpecifier(specifier, rootTests)),
    ).toEqual(Array.from({ length: 9 }, () => "unplaced"));
    // A workspace module on Windows, unplaced elsewhere.
    expect(placeSpecifier("C:\\app\\env", rootTests)).not.toBe("external");
  });

  test("an unreadable entry resolves on to the parent, as the runtime does", () => {
    expect(
      ["hoisted", "isolated"].map((specifier) =>
        placeSpecifier(specifier, tests),
      ),
    ).toEqual(["external", "external"]);
  });

  test("a relative directory resolves against the working directory", () => {
    expect(
      placeSpecifier("shared", path.relative(process.cwd(), rootTests) || "."),
    ).toBe("workspace");
  });
});
