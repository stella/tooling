import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "../../..");
const PLUGIN_PATH = path.join(
  ROOT,
  "packages/oxlint-plugin/dist/no-object-shape-mutation.mjs",
);

const lintSource = (source: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), "oxlint-shape-"));
  try {
    const configPath = path.join(dir, "oxlint.config.json");
    const filePath = path.join(dir, "sample.ts");
    writeFileSync(
      configPath,
      JSON.stringify({
        jsPlugins: [PLUGIN_PATH],
        rules: {
          "no-object-shape-mutation/no-object-shape-mutation": "error",
        },
      }),
    );
    writeFileSync(filePath, source);
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "--bun",
        path.join(ROOT, "node_modules/.bin/oxlint"),
        "-c",
        configPath,
        "--format",
        "json",
        filePath,
      ],
      cwd: dir,
      stderr: "pipe",
      stdout: "pipe",
    });
    const parsed: unknown = JSON.parse(result.stdout.toString());
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("diagnostics" in parsed) ||
      !Array.isArray(parsed.diagnostics)
    ) {
      throw new Error(`Unexpected oxlint output: ${result.stdout.toString()}`);
    }
    return parsed.diagnostics;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("no-object-shape-mutation", () => {
  test("reports Object.assign on existing target, Object.setPrototypeOf, and static delete", () => {
    const diagnostics = lintSource(`
      export const mutate = (target: Record<string, unknown>, extra: Record<string, unknown>) => {
        Object.assign(target, extra);
        Object.setPrototypeOf(target, null);
        delete target.foo;
      };
    `);
    expect(diagnostics).toHaveLength(3);
  });

  test("allows fresh object targets, dynamic delete, and host maps", () => {
    const diagnostics = lintSource(`
      export const safe = (
        source: Record<string, unknown>,
        key: string,
        el: { dataset: Record<string, string>; style: Record<string, string> },
      ) => {
        const merged = Object.assign({}, source);
        const nullProto = Object.assign(Object.create(null), source);
        delete source[key];
        delete process.env.TMP_FLAG;
        Object.assign(el.style, { color: "red" });
        delete el.dataset.ready;
        return [merged, nullProto];
      };
    `);
    expect(diagnostics).toHaveLength(0);
  });
});
