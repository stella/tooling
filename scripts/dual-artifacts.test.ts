import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import config from "../packages/oxlint-config/package.json";
import plugin from "../packages/oxlint-plugin/package.json";
import time from "../packages/time/package.json";

test.skipIf(process.env["CI"] !== "true").each([config, plugin, time])(
  "$name exposes the same runtime names through import and require",
  (manifest) => {
    const cwd = path.resolve(
      import.meta.dirname,
      "../packages",
      manifest.name.slice("@stll/".length),
    );
    const imports = [];
    for (const entry of Object.values(manifest.exports)) {
      if (typeof entry === "string") continue;
      for (const branch of [entry.import, entry.require]) {
        expect(existsSync(path.resolve(cwd, branch.types)), branch.types).toBe(
          true,
        );
      }
      imports.push([entry.import.default, entry.require.default]);
    }
    const result = spawnSync(
      "node",
      [
        "--input-type=module",
        "-e",
        `
      import assert from "node:assert/strict";
      import {createRequire} from "node:module";
      const require = createRequire(import.meta.url);
      for(const [esm,cjs] of JSON.parse(process.argv[1])){
        const names = Object.keys(await import(esm)).sort();
        assert.deepEqual(Object.keys(require(cjs)).sort(), names, cjs);
        const dynamic=await import(cjs);
        for (const name of names) assert.ok(name in dynamic, cjs + ": " + name);
      }
    `,
        JSON.stringify(imports),
      ],
      { cwd, encoding: "utf8", timeout: 10000 },
    );
    expect(result.status, result.stderr).toBe(0);
  },
  15000,
);
