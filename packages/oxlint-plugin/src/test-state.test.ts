import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import plugin, {
  configExportsOf,
  configModuleFile,
} from "./no-direct-test-state.ts";

const root = path.resolve(import.meta.dir, "../../..");
const FIXTURES = "packages/oxlint-plugin/fixtures/test-state";

const lintJson = (args: readonly string[], cwd: string) => {
  const result = Bun.spawnSync({
    cmd: [process.execPath, "lint", "--no-script", "--format", "json", ...args],
    cwd,
    stderr: "pipe",
    stdout: "pipe",
  });
  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
};

// Every case these fixtures must flag carries a disable directive, so a rule
// that stops flagging one leaves an unused directive and fails the run. The
// root oxlint.config.ts enables the rules for these paths, with options.
test("reports every test-state fixture case and nothing else", () => {
  const { exitCode, stdout } = lintJson(
    [
      "-c",
      "oxlint.config.ts",
      "--report-unused-disable-directives-severity=error",
      "--deny-warnings",
      FIXTURES,
      "packages/oxlint-plugin/fixtures/__tests__/no-dropped-fake-timers.fixture.ts",
      "packages/oxlint-plugin/fixtures/__tests__/no-dropped-fake-timers-globals.fixture.ts",
      "packages/oxlint-plugin/fixtures/__tests__/no-internal-module-mock.fixture.ts",
      "packages/oxlint-plugin/fixtures/__tests__/no-internal-module-mock-globals.fixture.ts",
    ],
    root,
  );
  const report: unknown = JSON.parse(stdout);

  expect({ exitCode, report }).toEqual({
    exitCode: 0,
    report: expect.objectContaining({ diagnostics: [] }),
  });
});

const scratch = realpathSync(
  mkdtempSync(path.join(tmpdir(), "no-direct-test-state-")),
);
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

let directories = 0;
/** A fresh directory under the scratch root, with `files` written into it. */
const directoryWith = (files: Record<string, string>): string => {
  directories += 1;
  const directory = path.join(scratch, String(directories));
  for (const [relative, text] of Object.entries(files)) {
    const file = path.join(directory, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return directory;
};

const CONFIG_MODULE =
  'import { createEnv } from "@t3-oss/env-core";\nexport const settings = createEnv({});\nexport const read = () => settings;\n';
const BUILDERS = [
  {
    module: { type: "package", specifier: "@t3-oss/env-core" },
    imported: "createEnv",
  },
] as const;

describe("configExportsOf", () => {
  test("reads the non-function constants a builder module exports", () => {
    const directory = directoryWith({
      "config.ts": CONFIG_MODULE,
      "plain.ts": "export const settings = {};\n",
      "aliased.ts":
        'import { createEnv as build } from "@t3-oss/env-core";\nconst built = build({});\nexport { built as renamed };\n',
    });
    expect(
      configExportsOf(path.join(directory, "config.ts"), BUILDERS),
    ).toEqual(new Set(["settings"]));
    expect(configExportsOf(path.join(directory, "plain.ts"), BUILDERS)).toEqual(
      new Set(),
    );
    expect(
      configExportsOf(path.join(directory, "aliased.ts"), BUILDERS),
    ).toEqual(new Set(["renamed"]));
  });

  test("matches a builder given by path against the module's import", () => {
    const directory = directoryWith({
      "lib/build.ts": "export const build = (value: object) => value;\n",
      "config.ts":
        'import { build } from "./lib/build";\nexport const settings = build({});\n',
    });
    const builders = [
      {
        module: { type: "file", file: path.join(directory, "lib/build.ts") },
        imported: "build",
      },
    ] as const;
    expect(
      configExportsOf(path.join(directory, "config.ts"), builders),
    ).toEqual(new Set(["settings"]));
  });

  test("a changed configuration module is read again", () => {
    const directory = directoryWith({ "config.ts": CONFIG_MODULE });
    const file = path.join(directory, "config.ts");
    expect(configExportsOf(file, BUILDERS)).toEqual(new Set(["settings"]));
    writeFileSync(
      file,
      CONFIG_MODULE.replace("settings", "renamed").replace(
        "=> settings",
        "=> renamed",
      ),
    );
    // A fixed modification time, unlike the write's own.
    utimesSync(file, 4_102_444_800, 4_102_444_800);
    expect(configExportsOf(file, BUILDERS)).toEqual(new Set(["renamed"]));
  });

  test("a module that does not parse is an error, not an empty set", () => {
    const directory = directoryWith({
      "broken.ts":
        'import { createEnv } from "@t3-oss/env-core";\nexport const = ;\n',
    });
    const file = path.join(directory, "broken.ts");
    expect(() => configExportsOf(file, BUILDERS)).toThrow(
      `Cannot parse ${file}`,
    );
  });
});

describe("configModuleFile", () => {
  const directory = directoryWith({
    "src/config.ts": CONFIG_MODULE,
    "src/indexed/index.ts": CONFIG_MODULE,
    "src/data.json": "{}\n",
    "src/styles.css": "a {}\n",
  });
  const importer = path.join(directory, "src/case.test.ts");
  const resolve = (source: string, within = directory) =>
    configModuleFile({
      source,
      importer,
      root: within,
      pathAliases: [
        { prefix: "@app/", directory: path.join(directory, "src") },
      ],
    });

  test("resolves relative, absolute and aliased source modules", () => {
    expect(
      [
        "./config",
        "./config.js",
        "./indexed",
        path.join(directory, "src/config"),
        "@app/config",
      ].map((source) => resolve(source)),
    ).toEqual([
      path.join(directory, "src/config.ts"),
      path.join(directory, "src/config.ts"),
      path.join(directory, "src/indexed/index.ts"),
      path.join(directory, "src/config.ts"),
      path.join(directory, "src/config.ts"),
    ]);
  });

  test("names no module for data, styles, packages and missing files", () => {
    expect(
      [
        "./data.json",
        "./styles.css",
        "./absent",
        "@t3-oss/env-core",
        "@other/config",
      ].map((source) => resolve(source)),
    ).toEqual([null, null, null, null, null]);
  });

  test("reads modules inside the root only", () => {
    expect(resolve("./config", path.join(directory, "elsewhere"))).toBeNull();
  });
});

const RULE = "no-direct-test-state";
const ruleNamed = () => {
  const rule = plugin.rules[RULE];
  if (rule === undefined || !("createOnce" in rule)) {
    throw new Error(`expected a createOnce rule ${RULE}`);
  }
  return rule;
};

// Runs the rule's per-file setup with `options`, as oxlint does before each
// file it lints from the repository root.
const setUp = (options: unknown[]) => {
  const context = Object.create(null);
  Object.defineProperties(context, {
    cwd: { value: root },
    filename: { value: path.join(root, FIXTURES, "__tests__/case.ts") },
    options: { value: options },
    sourceCode: { value: { text: "", getAllComments: () => [] } },
  });
  ruleNamed().createOnce(context).before?.();
};

describe("options", () => {
  test.each([
    [{}],
    [
      {
        fixtureModules: ["pkg", `./${FIXTURES}/fixture-package/src/test-state`],
      },
    ],
    [{ preloadFiles: [`./${FIXTURES}/helpers/setup-env.ts`] }],
    [{ helperDirs: [path.join(root, FIXTURES, "helpers")] }],
    [{ configBuilders: [{ module: "pkg", name: "build" }] }],
    [{ pathAliases: { "@config/": `./${FIXTURES}/config` } }],
  ])("accepts %j", (options) => {
    expect(() => setUp([options])).not.toThrow();
    expect(() => setUp([])).not.toThrow();
  });

  test.each([
    ["options must be an object", "pkg"],
    ["unknown option fixtureModule", { fixtureModule: "pkg" }],
    ["must name at least one module", { fixtureModules: [] }],
    ["must be an array of non-empty strings", { fixtureModules: "pkg" }],
    [
      '"./missing/test-state" resolves to no file',
      { fixtureModules: ["./missing/test-state"] },
    ],
    [
      `"./${FIXTURES}/helpers/absent.ts" is not a file`,
      { preloadFiles: [`./${FIXTURES}/helpers/absent.ts`] },
    ],
    [
      "must be an array of non-empty strings",
      { preloadFiles: [`./${FIXTURES}/helpers/setup-env.ts`, ""] },
    ],
    [
      `"./${FIXTURES}/helpers/helper.ts" is not a directory`,
      { helperDirs: [`./${FIXTURES}/helpers/helper.ts`] },
    ],
    [
      "entries must be { module, name }",
      { configBuilders: [{ module: "pkg" }] },
    ],
    [
      "must map specifier prefixes to directories",
      { pathAliases: ["@config/"] },
    ],
    [
      "must map non-empty specifier prefixes to directories",
      { pathAliases: { "@config/": "" } },
    ],
    [
      '"./missing" is not a directory',
      { pathAliases: { "@config/": "./missing" } },
    ],
  ])("rejects malformed options: %s", (message, options) => {
    expect(() => setUp([options])).toThrow(message);
  });
});

// A run with only this rule enabled, from a scratch checkout.
const lintScratch = (directory: string, files: readonly string[]) => {
  writeFileSync(
    path.join(directory, ".oxlintrc.json"),
    JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [
        path.join(import.meta.dir, "../dist/no-direct-test-state.mjs"),
      ],
      rules: { [`${RULE}/${RULE}`]: "error" },
    }),
  );
  return lintJson(["-c", ".oxlintrc.json", ...files], directory);
};

describe("modules the rule reads", () => {
  test("a file outside the rule's scope resolves no configuration module", () => {
    const directory = directoryWith({
      "broken.ts":
        'import { createEnv } from "@t3-oss/env-core";\nexport const = ;\n',
      "product.ts": 'import { settings } from "./broken";\nsettings.A = "x";\n',
      "case.test.ts":
        'import { settings } from "./broken";\nsettings.A = "x";\n',
    });
    expect(lintScratch(directory, ["product.ts"]).exitCode).toBe(0);
    const failed = lintScratch(directory, ["case.test.ts"]);
    expect(failed.exitCode).not.toBe(0);
    expect(failed.stdout + failed.stderr).toContain(
      `Cannot parse ${path.join(directory, "broken.ts")}`,
    );
  });

  test("a configuration module outside the working directory is not read", () => {
    const outside = directoryWith({ "config.ts": CONFIG_MODULE });
    const directory = directoryWith({
      "case.test.ts": `import { settings } from "../${path.basename(outside)}/config";\nsettings.A = "x";\nimport { settings as inside } from "./config";\ninside.A = "x";\n`,
      "config.ts": CONFIG_MODULE,
    });
    const { exitCode, stdout } = lintScratch(directory, ["case.test.ts"]);
    const report: unknown = JSON.parse(stdout);
    expect({ exitCode, report }).toEqual({
      exitCode: 1,
      report: expect.objectContaining({
        diagnostics: [
          expect.objectContaining({
            code: `${RULE}(${RULE})`,
            labels: [
              expect.objectContaining({
                span: expect.objectContaining({ line: 4 }),
              }),
            ],
          }),
        ],
      }),
    });
  });
});
