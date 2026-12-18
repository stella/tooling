import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  includesExport,
  includesModule,
  readModuleExportList,
  readModuleList,
  resolveModuleFile,
} from "./rule-options.ts";

const root = mkdtempSync(path.join(tmpdir(), "rule-options-"));
const write = (relative: string) => {
  const file = path.join(root, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, "export {};\n");
  return file;
};
const sleepFile = write("lib/sleep.ts");
const indexFile = write("lib/clock/index.tsx");
const moduleFile = write("lib/budget.mts");
const scriptFile = write("lib/legacy.js");
write("other/lib/sleep.ts");
const importer = path.join(root, "src/case.test.ts");
const scope = { label: "option", cwd: root };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("resolveModuleFile", () => {
  test.each([
    ["lib/sleep", sleepFile],
    ["lib/sleep.ts", sleepFile],
    ["lib/sleep.js", sleepFile],
    ["lib/clock", indexFile],
    ["lib/clock/index.jsx", indexFile],
    ["lib/budget.mjs", moduleFile],
    ["lib/legacy", scriptFile],
    ["lib/legacy.js", scriptFile],
    ["lib/missing", null],
    ["lib", null],
  ])("%s resolves to %s", (relative, file) => {
    expect(resolveModuleFile(path.join(root, relative))).toBe(file);
  });
});

describe("module options", () => {
  test("a path matches every relative spelling of the same file", () => {
    const modules = readModuleList(scope, ["./lib/sleep.ts"], []);
    expect(
      ["../lib/sleep", "../lib/sleep.js", "../../src/../lib/sleep.ts"].map(
        (source) => includesModule(modules, source, importer),
      ),
    ).toEqual([true, true, false]);
    expect(includesModule(modules, "../other/lib/sleep", importer)).toBe(false);
    expect(includesModule(modules, "lib/sleep", importer)).toBe(false);
  });

  test('"." and ".." name the directory index', () => {
    const modules = readModuleList(scope, ["./lib/clock"], []);
    const inside = path.join(root, "lib/clock/case.test.ts");
    const below = path.join(root, "lib/clock/nested/case.test.ts");
    expect(includesModule(modules, ".", inside)).toBe(true);
    expect(includesModule(modules, "..", below)).toBe(true);
    expect(includesModule(modules, ".", importer)).toBe(false);
  });

  test("an absolute path resolves like a relative one", () => {
    const modules = readModuleList(scope, [path.join(root, "lib/clock")], []);
    expect(includesModule(modules, "../lib/clock/index", importer)).toBe(true);
  });

  test("a package name matches only its exact specifier", () => {
    const modules = readModuleList(scope, ["@scope/sleep"], []);
    expect(includesModule(modules, "@scope/sleep", importer)).toBe(true);
    expect(includesModule(modules, "@scope/sleep/index", importer)).toBe(false);
  });

  test("an export matches by module and name", () => {
    const entries = readModuleExportList(scope, [
      { module: "../" + path.basename(root) + "/lib/sleep", name: "sleep" },
    ]);
    expect(
      includesExport(
        entries,
        { source: "../lib/sleep", imported: "sleep" },
        importer,
      ),
    ).toBe(true);
    expect(
      includesExport(
        entries,
        { source: "../lib/sleep", imported: "nap" },
        importer,
      ),
    ).toBe(false);
    expect(
      includesExport(
        entries,
        { source: "../other/lib/sleep", imported: "sleep" },
        importer,
      ),
    ).toBe(false);
  });

  test("a path that resolves to no file is a configuration error", () => {
    expect(() => readModuleList(scope, ["./lib/missing"], [])).toThrow(
      `option: "./lib/missing" resolves to no file from ${root}.`,
    );
    expect(() =>
      readModuleExportList(scope, [{ module: "../nowhere", name: "sleep" }]),
    ).toThrow('option: "../nowhere" resolves to no file');
  });
});
