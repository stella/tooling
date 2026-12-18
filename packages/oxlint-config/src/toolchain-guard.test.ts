/// <reference types="bun-types" />
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import toolchain from "../toolchain.json";
import { cloudSetupPath, generateCloudSetup } from "./cloud-setup";
import {
  cloudAttribution,
  cloudAttributionFix,
  cloudClaudeSettingsPath,
  cloudSessionStartHook,
  mergeCloudClaudeSettings,
} from "./cloud-setup-claude";
import type { parseCloudSetup } from "./cloud-setup-schema";
import { readGitTrackedOutput } from "./git-tracked-output";
import { REQUIRED_RELEASE_AGE_SECONDS } from "./quarantine-policy";
import {
  consumerCheckWorkflow,
  consumerRunnerVersion,
} from "./toolchain-consumer-checks";
import type { DependabotIgnoreDeclaration } from "./toolchain-dependabot";
import { sharedFormatTables } from "./toolchain-formatter";
import {
  checkToolchain,
  parseToolchainConfiguration,
  readToolchainInputs,
  toolchainRules,
} from "./toolchain-guard";
import { toolchainInputKind } from "./toolchain-inputs";
import { cloudNodeRelease } from "./toolchain-node";
import { packagePinKeys, parseToolchainPolicy } from "./toolchain-schema";

const policy = parseToolchainPolicy(toolchain);
const selectedNode = cloudNodeRelease(policy);
const validBunQuarantine = `[install]
minimumReleaseAge = ${REQUIRED_RELEASE_AGE_SECONDS}
minimumReleaseAgeExcludes = []

${sharedFormatTables(policy.formatter)}`;

test("large tracked file lists preserve all paths and toolchain diagnostics", () => {
  const root = mkdtempSync(path.join(tmpdir(), "stll-large-file-list-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], {
      cwd: root,
      input: "",
      encoding: "utf8",
    }).trim();
    // Populate only the index: thousands of irrelevant source files need no I/O.
    const paths = Array.from(
      { length: 6000 },
      (_, index) => `src/${"x".repeat(200)}-${index}.ts`,
    );
    paths.push(".node-version");
    const indexInput = paths
      .map((file) => `100644 ${blob}\t${file}\0`)
      .join("");
    execFileSync("git", ["update-index", "-z", "--index-info"], {
      cwd: root,
      input: indexInput,
    });
    writeFileSync(path.join(root, ".node-version"), "0.0.0\n");
    for (const mode of ["paths", "staged"] as const) {
      const output = readGitTrackedOutput(root, mode);
      expect(Buffer.byteLength(output)).toBeGreaterThan(1024 * 1024);
      const listed = output
        .split("\0")
        .filter((entry) => entry !== "")
        .map((entry) =>
          mode === "staged" ? entry.slice(entry.indexOf("\t") + 1) : entry,
        );
      expect(new Set(listed)).toEqual(new Set(paths));
    }
    expect(readToolchainInputs(root).trackedFiles).toEqual(new Set(paths));
    expect(checkToolchain({ root, policy })).toContainEqual(
      expect.objectContaining({ path: ".node-version", rule: "node-version" }),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 15_000);

const fixture = (
  files: Record<string, string>,
  untracked: Record<string, string> = {},
) => {
  const root = mkdtempSync(path.join(tmpdir(), "stll-shared-toolchain-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    const write = (entries: Record<string, string>) => {
      for (const [file, text] of Object.entries(entries)) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        writeFileSync(path.join(root, file), text);
      }
    };
    write(files);
    execFileSync("git", ["add", "-f", "."], { cwd: root });
    write(untracked);
    return checkToolchain({ root, policy });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test("consumer check declarations remain mandatory despite runtime and action opt-outs", () => {
  const workflow = ".github/workflows/consumer.yml";
  const declaration = {
    workflow,
    job: "consumer",
    packages: ["packages/library"],
    toolingVersion: consumerRunnerVersion,
    fixturePath: "tests/consumer",
  };
  const approved = policy.actions[consumerCheckWorkflow];
  const uses = `${consumerCheckWorkflow}@${approved?.sha ?? "1234567890abcdef1234567890abcdef12345678"}`;
  const invocation = `on:\n  schedule:\n    - cron: "0 3 * * *"\njobs:\n  consumer:\n    uses: ${uses} # ${approved?.version ?? "v1"}\n    with:\n      consumer-node: '${policy.consumerNode}'\n      packages: '["packages/library"]'\n      tooling-version: '${consumerRunnerVersion}'\n      fixture-path: tests/consumer\n`;
  const configuration = {
    consumerChecks: [declaration],
    optOuts: [
      { rule: "dependabot-policy", reason: "Consumer fixture" },
      {
        rule: "runtime-workflow",
        reason: "Verify mandatory consumer declaration",
      },
      { rule: "action-pins", reason: "Verify mandatory consumer declaration" },
    ],
  };
  const files = {
    "tests/consumer/consumer-compat.json": JSON.stringify({
      packages: [
        {
          package: "packages/library",
          fixture: "library",
          kind: "node",
          build: ["npm", "run", "build"],
          smoke: ["node", "smoke.mjs"],
        },
      ],
    }),
    "package.json": JSON.stringify({
      private: true,
      workspaces: ["packages/*"],
    }),
    [workflow]: invocation,
    "packages/library/package.json": JSON.stringify({
      name: "@example/library",
      version: "1.0.0",
      engines: { node: ">=20.10.0" },
    }),
    "stll-toolchain.json": JSON.stringify(configuration),
  };
  expect(fixture(files)).toEqual([]);
  const withoutSchedule = invocation.slice(invocation.indexOf("jobs:"));
  expect(
    fixture({ ...files, [workflow]: withoutSchedule }).some(({ message }) =>
      message.includes("on.schedule"),
    ),
  ).toBe(true);
  for (const mutation of [
    {
      ...files,
      "tests/consumer/consumer-compat.json": JSON.stringify({ packages: [] }),
    },
    { ...files, [workflow]: invocation.replace(policy.consumerNode, "26.0.0") },
    {
      ...files,
      [workflow]: invocation.replace(uses, `${consumerCheckWorkflow}@main`),
    },
    {
      ...files,
      "stll-toolchain.json": JSON.stringify({
        ...configuration,
        consumerChecks: [],
      }),
    },
    {
      ...files,
      "stll-toolchain.json": JSON.stringify({
        ...configuration,
        consumerChecks: [{ ...declaration, job: "missing" }],
      }),
    },
  ])
    expect(fixture(mutation).some(({ rule }) => rule === "configuration")).toBe(
      true,
    );
}, 15_000);

test("empty repositories do not acquire unrelated tool requirements", () => {
  expect(fixture({ "readme.txt": "hello" })).toEqual([]);
}, 15_000);

test("tracked root and nested action metadata cannot bypass snapshot discovery", () => {
  const config = JSON.stringify({
    optOuts: [{ rule: "dependabot-policy", reason: "Action metadata fixture" }],
  });
  for (const file of [
    "action.yml",
    "action.yaml",
    "tools/build/action.yml",
    "tools/deep/build/action.yaml",
    "vendor/build/action.yml",
    "node_modules/build/action.yaml",
  ]) {
    expect(
      fixture({
        [file]:
          "runs: {using: composite, steps: [{uses: 'actions/checkout@main'}]}",
        "stll-toolchain.json": config,
      }).some(
        ({ rule, path: source }) => rule === "action-pins" && source === file,
      ),
    ).toBe(true);
    expect(
      fixture(
        { "stll-toolchain.json": config },
        {
          [file]:
            "runs: {using: composite, steps: [{uses: 'actions/checkout@main'}]}",
        },
      ),
    ).toEqual([]);
  }
}, 15_000);

test("mise environment overrides remain part of the tracked configuration snapshot", () => {
  for (const file of [
    "mise.ci.toml",
    ".mise.production.toml",
    "tools/mise.ci.local.toml",
    ".config/mise/config.ci.toml",
    "mise/conf.d/node.toml",
  ])
    expect(
      fixture({ [file]: "[tools]\nnode = 'latest'" }).some(
        ({ rule, path: source }) =>
          rule === "runtime-manager" && source === file,
      ),
    ).toBe(true);
}, 15_000);

test("configuration discovery shares lockfile presence without parsing lock contents", () => {
  for (const file of ["bun.lock", "uv.lock", "tools/bun.lock", "tools/uv.lock"])
    expect(toolchainInputKind(file)).toBe("presence");
  for (const file of [
    "action.yml",
    "tools/action.yaml",
    ".github/workflows/ci.yml",
    "package.json",
    ".node-version",
  ])
    expect(toolchainInputKind(file)).toBe("config");
  for (const file of ["source.ts", "example/bun.lock.txt", "uv.lock.backup"])
    expect(toolchainInputKind(file)).toBeUndefined();
  expect(
    fixture({
      "bun.lock": "invalid opaque content",
      "uv.lock": "invalid opaque content",
      "stll-toolchain.json": JSON.stringify({
        optOuts: [
          { rule: "dependabot-policy", reason: "Lockfile presence fixture" },
        ],
      }),
    }),
  ).toEqual([
    expect.objectContaining({
      rule: "quarantine-policy",
      path: "bunfig.toml",
      message: expect.stringContaining("tracked root bunfig.toml"),
    }),
  ]);
}, 15_000);

test("Bun markers require a tracked quarantine policy while non-Bun repositories remain unaffected", () => {
  const configuration = {
    "stll-toolchain.json": JSON.stringify({
      optOuts: [{ rule: "dependabot-policy", reason: "Quarantine fixture" }],
    }),
  };
  const manifest = JSON.stringify({ packageManager: `bun@${policy.bun}` });
  const lockfile = JSON.stringify({ lockfileVersion: 1, packages: {} });
  const bunInputs = [
    { "bun.lock": lockfile },
    { "tools/bun.lock": lockfile },
    { "package.json": manifest },
    { "tools/package.json": manifest },
  ] as const satisfies readonly Record<string, string>[];
  for (const files of bunInputs) {
    const input = { ...configuration, ...files };
    expect(
      fixture(input).filter(({ rule }) => rule === "quarantine-policy"),
    ).toEqual([
      expect.objectContaining({
        path: "bunfig.toml",
        message: expect.stringContaining("stll-quarantine --sync"),
      }),
    ]);
    expect(
      fixture({ ...input, "bunfig.toml": validBunQuarantine }).filter(
        ({ rule }) => rule === "quarantine-policy",
      ),
    ).toEqual([]);
    expect(
      fixture({
        ...input,
        "bunfig.toml":
          "[install]\nminimumReleaseAge = 0\nminimumReleaseAgeExcludes = []\n",
      }).filter(({ rule }) => rule === "quarantine-policy"),
    ).toContainEqual(
      expect.objectContaining({
        message: expect.stringContaining(
          `minimumReleaseAge = ${REQUIRED_RELEASE_AGE_SECONDS}`,
        ),
      }),
    );
  }
  expect(
    fixture(
      { ...configuration, "bun.lock": lockfile },
      { "bunfig.toml": validBunQuarantine },
    ).filter(({ rule }) => rule === "quarantine-policy"),
  ).toHaveLength(1);
  for (const files of [
    {},
    { "package.json": JSON.stringify({ name: "plain-package" }) },
    { "package.json": JSON.stringify({ packageManager: "npm@10.0.0" }) },
    { "package-lock.json": "{}" },
    { "examples/bun.lock.txt": "example" },
  ] as const) {
    expect(
      fixture({ ...configuration, ...files }).filter(
        ({ rule }) => rule === "quarantine-policy",
      ),
    ).toEqual([]);
  }
}, 15_000);

test("Docker action policy opt-outs require a tracked explicit reason", () => {
  const action =
    "runs: {using: composite, steps: [{uses: 'docker://alpine:3'}]}";
  const base = {
    "action.yml": action,
    "stll-toolchain.json": JSON.stringify({
      optOuts: [{ rule: "dependabot-policy", reason: "Action fixture" }],
    }),
  };
  expect(fixture(base).some(({ rule }) => rule === "action-pins")).toBe(true);
  expect(
    fixture({
      ...base,
      "stll-toolchain.json": JSON.stringify({
        optOuts: [
          { rule: "dependabot-policy", reason: "Action fixture" },
          {
            rule: "action-pins",
            reason: "Repository maintains Docker image action digest policy",
          },
        ],
      }),
    }),
  ).toEqual([]);
}, 15_000);

test("permitted named rules have reasoned opt-outs; mandatory and malformed choices fail", () => {
  expect(new Set(toolchainRules).size).toBe(toolchainRules.length);
  for (const rule of toolchainRules) {
    if (rule === "rust-version") {
      expect(() =>
        parseToolchainConfiguration({ optOuts: [{ rule, reason: "skip" }] }),
      ).toThrow("rust-version requires expiring");
      continue;
    }
    if (
      rule === "node-engine" ||
      rule === "cloud-setup-drift" ||
      rule === "type-aware-projects" ||
      rule === "workflow-trust" ||
      rule === "workflow-trigger" ||
      rule === "quarantine-policy"
    ) {
      expect(() =>
        parseToolchainConfiguration({
          optOuts: [{ rule, reason: "Explicit repository decision" }],
        }),
      ).toThrow(`${rule} cannot be opted out`);
      continue;
    }
    expect(
      parseToolchainConfiguration({
        optOuts: [{ rule, reason: "Explicit repository decision" }],
      }).disabled.has(rule),
    ).toBe(true);
    expect(() =>
      parseToolchainConfiguration({ optOuts: [{ rule, reason: " " }] }),
    ).toThrow();
  }
  for (const input of [
    { optOuts: [{ rule: "typo", reason: "reason" }] },
    { optOuts: true },
    { optOuts: [], skip: true },
    { optOuts: [{ rule: "bun-pins", reason: "a", path: "any" }] },
    {
      optOuts: [
        { rule: "bun-pins", reason: "a" },
        { rule: "bun-pins", reason: "b" },
      ],
    },
  ])
    expect(() => parseToolchainConfiguration(input)).toThrow();
}, 15_000);

test("untracked and invalid opt-outs cannot conceal a failing runtime", () => {
  const failing = { ".node-version": "0.0.0\n" };
  const config = JSON.stringify({
    optOuts: [{ rule: "node-version", reason: "Separate runtime requirement" }],
  });
  expect(fixture({ ...failing, "stll-toolchain.json": config })).toEqual([]);
  expect(
    fixture(failing, { "stll-toolchain.json": config }).map(
      (entry) => entry.rule,
    ),
  ).toEqual(["node-version"]);
  expect(
    fixture({ ...failing, "stll-toolchain.json": "{}" }).map(
      (entry) => entry.rule,
    ),
  ).toEqual(["node-version"]);
  expect(
    fixture({ ...failing, "stll-toolchain.json": '{"optOuts":true}' }).map(
      (entry) => entry.rule,
    ),
  ).toEqual(["configuration", "node-version"]);
}, 15_000);

test("policy rejects schema drift, missing or inexact pins and invalid SHAs", () => {
  expect(policy.packages).toEqual(
    Object.fromEntries(packagePinKeys.map((key) => [key, toolchain[key]])),
  );
  for (const key of [
    ...packagePinKeys,
    "bun",
    "typescript",
    "node",
    "python",
    "rust",
  ])
    expect(() => parseToolchainPolicy({ ...toolchain, [key]: null })).toThrow();
  for (const key of packagePinKeys)
    expect(() =>
      parseToolchainPolicy({ ...toolchain, [key]: "^1.2.3" }),
    ).toThrow();
  expect(() =>
    parseToolchainPolicy({ ...toolchain, schemaVersion: 2 }),
  ).toThrow();
  expect(() =>
    parseToolchainPolicy({ ...toolchain, typescript: "^7.0.2" }),
  ).toThrow();
  expect(() =>
    parseToolchainPolicy({
      ...toolchain,
      actions: { checkout: { sha: "main", version: "v1" } },
    }),
  ).toThrow();
  expect(() =>
    parseToolchainPolicy({
      ...toolchain,
      dependabot: { ...toolchain.dependabot, cooldown: { defaultDays: 0 } },
    }),
  ).toThrow();
}, 15_000);

test("all package and runtime diagnostics survive orchestration and only named rules opt out", () => {
  const files = {
    "package.json": JSON.stringify({
      devDependencies: { oxlint: "latest" },
      packageManager: `bun@${policy.bun}`,
    }),
    "bunfig.toml": validBunQuarantine,
    ".node-version": "0.0.0",
    "stll-toolchain.json": JSON.stringify({
      optOuts: [{ rule: "dependabot-policy", reason: "Dependency fixture" }],
    }),
  };
  expect(fixture(files).map((entry) => entry.rule)).toEqual([
    "package-pins",
    "node-version",
  ]);
  expect(
    fixture({
      ...files,
      "stll-toolchain.json": JSON.stringify({
        optOuts: [
          { rule: "dependabot-policy", reason: "Dependency fixture" },
          { rule: "node-version", reason: "Separate runtime" },
        ],
      }),
    }).map((entry) => entry.rule),
  ).toEqual(["package-pins"]);
}, 15_000);

test("GitHub origin identity reaches prefixed workflow selector validation", () => {
  const checkout = policy.actions["actions/checkout"];
  const setup = policy.actions["actions/setup-node"];
  if (checkout === undefined || setup === undefined)
    throw new Error("Missing workflow action pins");
  for (const origin of [
    "https://github.com/stella/example.git",
    "git@github.com:stella/example.git",
    "ssh://git@github.com/stella/example.git",
    "https://github.com/stella/example",
    "https://github.com/foreign/example.git",
  ]) {
    const root = mkdtempSync(path.join(tmpdir(), "stll-checkout-binding-"));
    try {
      execFileSync("git", ["init", "-q", root]);
      execFileSync("git", ["remote", "add", "origin", origin], { cwd: root });
      mkdirSync(path.join(root, ".github/workflows"), { recursive: true });
      writeFileSync(path.join(root, ".node-version"), policy.node);
      writeFileSync(
        path.join(root, "stll-toolchain.json"),
        JSON.stringify({
          optOuts: [
            { rule: "dependabot-policy", reason: "Workflow identity fixture" },
          ],
        }),
      );
      writeFileSync(
        path.join(root, ".github/workflows/ci.yml"),
        `jobs:\n  test:\n    steps:\n      - uses: actions/checkout@${checkout.sha} # ${checkout.version}\n        with: {repository: stella/example, path: source}\n      - uses: actions/setup-node@${setup.sha} # ${setup.version}\n        with: {node-version-file: source/.node-version}`,
      );
      execFileSync("git", ["add", "."], { cwd: root });
      const diagnostics = checkToolchain({ root, policy });
      expect(diagnostics.some(({ rule }) => rule === "runtime-workflow")).toBe(
        origin.includes("foreign"),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
}, 15_000);

test("configuration readers accept only resolved targets inside the tracked tree", () => {
  for (const target of [
    "outside",
    "untracked",
    "tracked",
    "parent-directory",
  ]) {
    const workspace = mkdtempSync(path.join(tmpdir(), "stll-config-boundary-"));
    const root = path.join(workspace, "repository");
    mkdirSync(root);
    execFileSync("git", ["init", "-q", root]);
    try {
      if (target === "parent-directory") {
        mkdirSync(path.join(root, "tools"));
        writeFileSync(path.join(root, "tools/.node-version"), policy.node);
        execFileSync("git", ["add", "."], { cwd: root });
        rmSync(path.join(root, "tools"), { recursive: true });
        mkdirSync(path.join(workspace, "tools"));
        writeFileSync(path.join(workspace, "tools/.node-version"), policy.node);
        symlinkSync(path.join(workspace, "tools"), path.join(root, "tools"));
      } else {
        const aliasTarget =
          target === "outside"
            ? path.join(workspace, ".nvmrc")
            : path.join(root, ".nvmrc");
        writeFileSync(aliasTarget, policy.node);
        symlinkSync(aliasTarget, path.join(root, ".node-version"));
        execFileSync("git", ["add", ".node-version"], { cwd: root });
        if (target === "tracked")
          execFileSync("git", ["add", ".nvmrc"], { cwd: root });
      }
      const diagnostics = checkToolchain({ root, policy });
      if (target === "tracked") {
        expect(diagnostics).toEqual([]);
        continue;
      }
      expect(diagnostics).toEqual([
        {
          rule: "configuration",
          path:
            target === "parent-directory"
              ? "tools/.node-version"
              : ".node-version",
          line: 1,
          message: "cannot read tracked configuration file",
        },
      ]);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  }
}, 15_000);

test("a reasoned opt-out cannot hide a Node support range outside the shared series", () => {
  const diagnostics = fixture({
    "package.json": JSON.stringify({ engines: { node: "<26" } }),
    "stll-toolchain.json": JSON.stringify({
      optOuts: [{ rule: "node-engine", reason: "Alternate runtime" }],
    }),
  });
  expect(diagnostics.some(({ rule }) => rule === "node-engine")).toBe(true);
  expect(
    diagnostics.some(
      ({ rule, message }) =>
        rule === "configuration" && message.includes("cannot be opted out"),
    ),
  ).toBe(true);
}, 15_000);

test("repository configuration accepts an explicit cloud declaration without changing opt-outs", () => {
  const cloud = {
    services: ["postgres", "valkey"],
    envFile: ".env",
    install: "bun install --frozen-lockfile",
  } satisfies NonNullable<ReturnType<typeof parseCloudSetup>>;
  const configured = parseToolchainConfiguration({
    optOuts: [{ rule: "bun-pins", reason: "Repository decision" }],
    cloud,
  });
  expect(configured.cloud).toEqual(cloud);
  expect(parseToolchainConfiguration({ cloud }).cloud).toEqual(cloud);
  expect([...configured.disabled]).toEqual(["bun-pins"]);
  expect(parseToolchainConfiguration({ optOuts: [] }).cloud).toBeUndefined();
  expect(
    parseToolchainConfiguration({
      optOuts: [],
      cloud: { install: cloud.install, services: [] },
    }).cloud?.services,
  ).toEqual([]);
}, 15_000);

test("unknown root keys and malformed cloud declarations fail through the tracked configuration boundary", () => {
  const cloud = {
    services: [],
    install: "bun install --frozen-lockfile",
    envFile: ".env",
  };
  for (const input of [
    { optOuts: [], cloud, extra: true },
    { optOuts: [], cloud: null },
    { optOuts: [], cloud: { ...cloud, services: ["mysql"] } },
    { optOuts: [], cloud: { ...cloud, services: ["valkey", "valkey"] } },
    { optOuts: [], cloud: { ...cloud, install: "bun install" } },
    { optOuts: [], cloud: { ...cloud, environment: "test" } },
    { optOuts: [], cloud: { ...cloud, envFile: "../.env" } },
  ]) {
    expect(() => parseToolchainConfiguration(input)).toThrow();
    expect(
      fixture({ "stll-toolchain.json": JSON.stringify(input) }).some(
        ({ rule }) => rule === "configuration",
      ),
    ).toBe(true);
  }
  const invalid = fixture({
    ".node-version": "latest",
    "stll-toolchain.json": JSON.stringify({
      optOuts: [{ rule: "node-version", reason: "Repository decision" }],
      cloud: null,
    }),
  });
  expect(invalid.some(({ rule }) => rule === "configuration")).toBe(true);
  expect(invalid.some(({ rule }) => rule === "node-version")).toBe(true);
}, 15_000);

const cloudDeclaration = {
  services: [],
  install: "bun install --frozen-lockfile",
} as const;
const cloudFixtureFiles = () => ({
  [cloudClaudeSettingsPath]: mergeCloudClaudeSettings(undefined),
  "stll-toolchain.json": JSON.stringify({
    optOuts: [],
    cloud: cloudDeclaration,
  }),
  ".node-version": `${selectedNode}\n`,
});

test("cloud setup guard rejects missing, drifted and stray tracked scripts and accepts generated bytes", () => {
  const files = cloudFixtureFiles();
  const script = generateCloudSetup({
    policy,
    cloud: { ...cloudDeclaration, services: [] },
    nodeVersion: selectedNode,
  });
  expect(fixture({ ...files, [cloudSetupPath]: script })).toEqual([]);
  for (const text of [undefined, script + "\n", "#!/bin/bash\nexit 0\n"])
    expect(
      fixture({
        ...files,
        ...(text === undefined ? {} : { [cloudSetupPath]: text }),
      }).some(({ rule }) => rule === "cloud-setup-drift"),
    ).toBe(true);
  expect(
    fixture({ [cloudSetupPath]: script }).some(
      ({ rule }) => rule === "cloud-setup-drift",
    ),
  ).toBe(true);
  expect(fixture({}, { [cloudSetupPath]: script })).toEqual([]);
}, 15_000);

test("the cloud guard detects an older selector even with its matching generated script", () => {
  const previous = "26.10.0";
  const script = generateCloudSetup({
    policy,
    cloud: { ...cloudDeclaration, services: [] },
    nodeVersion: previous,
  });
  const result = fixture({
    ...cloudFixtureFiles(),
    ".node-version": previous,
    [cloudSetupPath]: script,
  });
  expect(
    result.some(
      ({ rule, message }) =>
        rule === "cloud-setup-drift" && message.includes(selectedNode),
    ),
  ).toBe(true);
});

test("cloud generation requires an exact tracked root Node patch within the shared series", () => {
  const files = cloudFixtureFiles();
  for (const nodeVersion of [
    undefined,
    "26",
    "26.x",
    "26.10",
    "24.15.0",
    "26.10.0-rc.1",
  ])
    expect(
      fixture({
        "stll-toolchain.json": files["stll-toolchain.json"],
        ...(nodeVersion === undefined ? {} : { ".node-version": nodeVersion }),
      }).some(({ rule }) => rule === "cloud-setup-drift"),
    ).toBe(true);
  expect(
    fixture(
      { "stll-toolchain.json": files["stll-toolchain.json"] },
      { ".node-version": "26.10.0" },
    ).some(({ rule }) => rule === "cloud-setup-drift"),
  ).toBe(true);
}, 15_000);

test("published engine floors permit only an exact selector in the declared workflow job", () => {
  const setup = policy.actions["actions/setup-node"];
  if (setup === undefined) throw new Error("Missing setup-node action policy");
  const declaration = {
    package: "packages/library",
    workflow: ".github/workflows/ci.yml",
    job: "node-floor",
  };
  const floorStep = `      - uses: actions/setup-node@${setup.sha} # ${setup.version}\n        with: {node-version: 20.10.0}`;
  const ordinaryStep = `      - uses: actions/setup-node@${setup.sha} # ${setup.version}\n        with: {node-version-file: .node-version}`;
  const workflow = `jobs:\n  node-floor:\n    steps:\n${floorStep}\n  ordinary:\n    steps:\n${ordinaryStep}\n`;
  const config = {
    optOuts: [
      { rule: "dependabot-policy", reason: "Published engine floor fixture" },
    ],
    engineFloors: [declaration],
  };
  const base = {
    "package.json": JSON.stringify({
      private: true,
      workspaces: ["packages/*"],
    }),
    "packages/library/package.json": JSON.stringify({
      name: "@example/library",
      version: "1.0.0",
      engines: { node: ">=20.10.0" },
    }),
    ".node-version": policy.node,
    ".github/workflows/ci.yml": workflow,
    "stll-toolchain.json": JSON.stringify(config),
  };
  expect(fixture(base)).toEqual([]);
  const disabledWorkflow = JSON.stringify({
    ...config,
    optOuts: [
      ...config.optOuts,
      { rule: "runtime-workflow", reason: "Scoped floor validation fixture" },
    ],
  });
  expect(fixture({ ...base, "stll-toolchain.json": disabledWorkflow })).toEqual(
    [],
  );
  const mismatchStep = floorStep.replace("20.10.0", "22.10.0");
  for (const steps of [
    [floorStep, mismatchStep],
    [mismatchStep, floorStep],
  ]) {
    const diagnostics = fixture({
      ...base,
      "stll-toolchain.json": disabledWorkflow,
      ".github/workflows/ci.yml": workflow.replace(floorStep, steps.join("\n")),
    });
    expect(diagnostics.map(({ rule }) => rule)).toEqual(["configuration"]);
    expect(diagnostics.at(0)?.message).toContain(
      `${declaration.workflow}:${declaration.job}`,
    );
  }
  expect(
    fixture({
      ...base,
      "package.json": JSON.stringify({
        name: "@example/root-library",
        version: "1.0.0",
        engines: { node: ">=20.10.0" },
        workspaces: ["packages/*"],
      }),
      "stll-toolchain.json": JSON.stringify({
        ...config,
        engineFloors: [{ ...declaration, package: "." }],
      }),
    }),
  ).toEqual([]);
  for (const selector of [
    "22.10.0",
    "20.9.9",
    "20",
    "20.x",
    "^20.10.0",
    "20.10.0-rc.1",
  ]) {
    const diagnostics = fixture({
      ...base,
      ".github/workflows/ci.yml": workflow.replace(
        "node-version: 20.10.0",
        `node-version: '${selector}'`,
      ),
    });
    expect(
      diagnostics.some(
        ({ rule }) => rule === "configuration" || rule === "runtime-workflow",
      ),
    ).toBe(true);
  }
  const undeclared = fixture({
    ...base,
    ".github/workflows/ci.yml": workflow.replace(ordinaryStep, floorStep),
  });
  expect(
    undeclared.some(
      ({ rule, path: file }) =>
        rule === "runtime-workflow" && file === declaration.workflow,
    ),
  ).toBe(true);
  expect(undeclared.some(({ rule }) => rule === "configuration")).toBe(false);
  const floatingAction = fixture({
    ...base,
    ".github/workflows/ci.yml": workflow.replace(
      `actions/setup-node@${setup.sha}`,
      "actions/setup-node@main",
    ),
  });
  expect(floatingAction.some(({ rule }) => rule === "action-pins")).toBe(true);
  const wrongGlobal = fixture({ ...base, ".node-version": "20.10.0" });
  expect(wrongGlobal.some(({ rule }) => rule === "node-version")).toBe(true);
  for (const entry of [
    { ...declaration, package: "packages/missing" },
    { ...declaration, workflow: ".github/workflows/missing.yml" },
    { ...declaration, job: "missing" },
  ]) {
    expect(
      fixture({
        ...base,
        "stll-toolchain.json": JSON.stringify({
          ...config,
          engineFloors: [entry],
        }),
      }).some(({ rule }) => rule === "configuration"),
    ).toBe(true);
  }
  const noSetup = fixture({
    ...base,
    ".github/workflows/ci.yml": workflow.replace(
      floorStep,
      "      - run: echo floor",
    ),
  });
  expect(noSetup.some(({ rule }) => rule === "configuration")).toBe(true);
  for (const job of [
    `uses: actions/setup-node@${setup.sha} # ${setup.version}\n    with: {node-version: 20.10.0}`,
    `uses: example/workflows/.github/workflows/node.yml@${"a".repeat(40)}\n    steps:\n${floorStep}`,
    "steps: null",
  ]) {
    const diagnostics = fixture({
      ...base,
      ".github/workflows/ci.yml": `jobs:\n  node-floor:\n    ${job}\n`,
    });
    expect(diagnostics.some(({ rule }) => rule === "configuration")).toBe(true);
  }
  for (const manifest of [
    {
      name: "@example/library",
      version: "1.0.0",
      private: true,
      engines: { node: ">=20.10.0" },
    },
    { name: "@example/library", version: "1.0.0" },
    {
      name: "@example/library",
      version: "1.0.0",
      engines: { node: "invalid" },
    },
  ]) {
    expect(
      fixture({
        ...base,
        "packages/library/package.json": JSON.stringify(manifest),
      }).some(({ rule }) => rule === "configuration"),
    ).toBe(true);
  }
}, 15_000);

test("engine floor configuration is closed, scoped and independent of optional opt-outs", () => {
  const entry = {
    package: "packages/library",
    workflow: ".github/workflows/ci.yml",
    job: "node-floor",
  };
  const configured = parseToolchainConfiguration({ engineFloors: [entry] });
  expect(configured.disabled.size).toBe(0);
  expect(configured.engineFloors).toEqual([entry]);
  for (const engineFloors of [
    null,
    true,
    "floor",
    [null],
    [{ ...entry, reason: "extra" }],
    [{ ...entry, job: "" }],
    [{ ...entry, package: "../library" }],
    [{ ...entry, package: "/packages/library" }],
    [{ ...entry, package: "C:/packages/library" }],
    [{ ...entry, workflow: "README.md" }],
    [entry, entry],
  ])
    expect(() => parseToolchainConfiguration({ engineFloors })).toThrow();
}, 15_000);

test("Node compatibility declarations bind one tracked published package and exact step", () => {
  const setup = policy.actions["actions/setup-node"];
  if (setup === undefined) throw new Error("Missing setup-node policy");
  const entry = {
    package: "packages/cli",
    workflow: ".github/workflows/publish.yml",
    job: "pack",
    step: "smoke",
    version: "22.23.4",
    reason: "Exercise supported Node compatibility.",
  };
  const step = `      - id: smoke\n        uses: actions/setup-node@${setup.sha} # ${setup.version}\n        with: {node-version: 22.23.4}\n`;
  const configured = (steps: string, range = ">=20") =>
    fixture({
      "package.json": JSON.stringify({
        private: true,
        workspaces: ["packages/*"],
      }),
      "packages/cli/package.json": JSON.stringify({
        name: "@example/cli",
        version: "1.0.0",
        engines: { node: range },
      }),
      [entry.workflow]: `jobs:\n  pack:\n    steps:\n${steps}`,
      "stll-toolchain.json": JSON.stringify({
        nodeCompatibility: [entry],
        optOuts: [
          {
            rule: "runtime-workflow",
            reason: "Configuration proof remains mandatory.",
          },
        ],
      }),
    }).filter(({ rule }) => rule === "configuration");
  expect(configured(step)).toEqual([]);
  for (const changed of [
    "",
    step + step,
    step.replace("id: smoke", "id: other"),
    step.replace("22.23.4", "22.23.3"),
  ])
    expect(configured(changed).length).toBeGreaterThan(0);
  expect(configured(step, ">=24").length).toBeGreaterThan(0);
}, 15_000);

test("dynamic selector declarations fail when absent, stale, duplicated by aliases or static", () => {
  const file = ".github/workflows/example.yml";
  const entry = {
    path: file,
    at: "jobs.example.container",
    kind: "image",
    reason: "Scoped image producer",
  };
  const source = "jobs:\n  example:\n    container: '${{ vars.IMAGE }}'\n";
  const configured = (text: string, entries: unknown[]) =>
    fixture({
      [file]: text,
      "stll-toolchain.json": JSON.stringify({ dynamicSelectors: entries }),
    }).filter(
      ({ rule }) => rule === "configuration" || rule === "runtime-docker",
    );
  expect(configured(source, [])).toMatchObject([{ rule: "runtime-docker" }]);
  expect(configured(source, [entry])).toEqual([]);
  for (const text of [
    source.replace("${{ vars.IMAGE }}", "custom/image:tag"),
    "jobs: {}\n",
  ])
    expect(configured(text, [entry])).toMatchObject([
      { rule: "configuration" },
    ]);
  expect(
    configured(source, [{ ...entry, path: ".github/workflows/missing.yml" }]),
  ).toHaveLength(2);
  const composeEntry = {
    path: "compose.yml",
    at: "services.example.image",
    kind: "image",
    reason: "Scoped service image",
  };
  const multi = fixture({
    "compose.yml":
      "services:\n  example:\n    image: '${IMAGE}'\n---\nservices:\n  example:\n    image: '${IMAGE}'\n",
    "stll-toolchain.json": JSON.stringify({ dynamicSelectors: [composeEntry] }),
  });
  expect(multi.some(({ rule }) => rule === "configuration")).toBe(true);
}, 15_000);

test("tracked shell and service image declarations share the strict Rust exception boundary", () => {
  const sources = {
    "scripts/rust.sh": `cargo +${policy.rust} hawk`,
    "scripts/ci-service-images.json": JSON.stringify({
      rust: `rust:${policy.rust}`,
    }),
  };
  expect(fixture(sources)).toEqual([]);
  for (const [file, source] of Object.entries(sources)) {
    const changed = {
      ...sources,
      [file]: source.replaceAll(policy.rust, "1.97.1"),
    };
    expect(
      fixture(changed).filter(({ rule }) => rule === "rust-version"),
    ).toHaveLength(1);
    expect(
      fixture({
        ...changed,
        "stll-toolchain.json": JSON.stringify({
          rustExceptions: [
            {
              pin: "1.97.1",
              reason: "Compiler support tracked upstream",
              tracking: "https://github.com/stella/tooling/issues/123",
              expires: "2099-01-01",
            },
          ],
        }),
      }),
    ).toEqual([]);
  }
}, 15_000);

test("tracked extensionless shell shebangs enter Rust policy discovery", () => {
  for (const interpreter of [
    "/bin/sh",
    "/usr/bin/bash",
    "/usr/bin/env bash",
    "/usr/bin/env -S bash -eu",
  ]) {
    const file = "scripts/rust-check";
    const source = `#!${interpreter}\ncargo +${policy.rust} test\n`;
    expect(fixture({ [file]: source })).toEqual([]);
    expect(
      fixture({ [file]: source.replace(policy.rust, "nightly") }),
    ).toMatchObject([{ rule: "rust-version", path: file }]);
  }
  expect(
    fixture({
      "scripts/rust-check": "#!/usr/bin/env python3\n# cargo +nightly test",
      README: "cargo +nightly test",
    }),
  ).toEqual([]);
  expect(
    fixture({
      "vendor/rust-check": "#!/bin/sh\ncargo +nightly test",
      "node_modules/rust-check": "#!/bin/sh\ncargo +nightly test",
    }),
  ).toEqual([]);
}, 15_000);

test("shell discovery skips initialized and absent tracked submodules", () => {
  const root = mkdtempSync(path.join(tmpdir(), "stll-gitlink-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    execFileSync(
      "git",
      [
        "update-index",
        "--add",
        "--cacheinfo",
        `160000,${"a".repeat(40)},.ai/shared`,
      ],
      { cwd: root },
    );
    expect(readToolchainInputs(root).diagnostics).toEqual([]);
    mkdirSync(path.join(root, ".ai/shared"), { recursive: true });
    expect(readToolchainInputs(root).diagnostics).toEqual([]);
    expect(readToolchainInputs(root).files).toEqual({});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 15_000);

test("optional shebang discovery skips symlinks without tracked regular targets", () => {
  for (const target of [
    "directory",
    "untracked",
    "missing",
    "absolute",
    "tracked",
  ]) {
    const workspace = mkdtempSync(path.join(tmpdir(), "stll-shebang-links-"));
    const root = path.join(workspace, "repository");
    mkdirSync(root);
    try {
      execFileSync("git", ["init", "-q", root]);
      const source = `#!/bin/sh\ncargo +${policy.rust} test\n`;
      let destination = "missing";
      if (target === "directory") {
        mkdirSync(path.join(root, ".ai"));
        writeFileSync(path.join(root, ".ai/README.md"), "Instructions");
        execFileSync("git", ["add", ".ai"], { cwd: root });
        destination = ".ai";
      }
      if (target === "untracked" || target === "tracked") {
        destination = "program";
        writeFileSync(path.join(root, destination), source);
        if (target === "tracked")
          execFileSync("git", ["add", destination], { cwd: root });
      }
      if (target === "absolute") {
        destination = path.join(workspace, "external-script");
        writeFileSync(destination, "#!/bin/sh\ncargo +nightly test\n");
      }
      symlinkSync(destination, path.join(root, "script"));
      execFileSync("git", ["add", "script"], { cwd: root });
      expect(checkToolchain({ root, policy })).toEqual([]);
      if (target === "tracked") {
        expect(readToolchainInputs(root).files["script"]).toBe(source);
        writeFileSync(
          path.join(root, destination),
          source.replace(policy.rust, "nightly"),
        );
        expect(checkToolchain({ root, policy })).toMatchObject([
          { rule: "rust-version", path: "program" },
          { rule: "rust-version", path: "script" },
        ]);
      }
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  }
}, 15_000);

test("cloud drift requires the tracked remote-only SessionStart hook while preserving script checks", () => {
  const files = cloudFixtureFiles();
  const script = generateCloudSetup({
    policy,
    cloud: { ...cloudDeclaration, services: [] },
    nodeVersion: selectedNode,
  });
  for (const settings of [
    undefined,
    "{}",
    "{",
    JSON.stringify({
      disableAllHooks: true,
      hooks: { SessionStart: [cloudSessionStartHook] },
    }),
    JSON.stringify({
      hooks: {
        SessionStart: [{ ...cloudSessionStartHook, matcher: "startup" }],
      },
    }),
  ]) {
    const tracked = {
      ...Object.fromEntries(
        Object.entries(files).filter(
          ([file]) => file !== cloudClaudeSettingsPath,
        ),
      ),
      [cloudSetupPath]: script,
      ...(settings === undefined
        ? {}
        : { [cloudClaudeSettingsPath]: settings }),
    };
    expect(fixture(tracked)).toContainEqual(
      expect.objectContaining({
        path: cloudClaudeSettingsPath,
        rule: "cloud-setup-drift",
      }),
    );
    expect(
      fixture(tracked).some(({ path: file }) => file === cloudSetupPath),
    ).toBe(false);
    if (settings === undefined)
      expect(
        fixture(tracked, {
          [cloudClaudeSettingsPath]: files[cloudClaudeSettingsPath],
        }),
      ).toContainEqual(
        expect.objectContaining({
          path: cloudClaudeSettingsPath,
          rule: "cloud-setup-drift",
        }),
      );
  }
}, 15_000);

test("cloud drift requires empty commit and pull request attribution with the exact repair", () => {
  const files = cloudFixtureFiles();
  const script = generateCloudSetup({
    policy,
    cloud: { ...cloudDeclaration, services: [] },
    nodeVersion: selectedNode,
  });
  const hooks = { SessionStart: [cloudSessionStartHook] };
  const attributionDrift = {
    rule: "cloud-setup-drift" as const,
    path: cloudClaudeSettingsPath,
    line: 1,
    message: `tracked Claude attribution is missing or differs from shared policy; run stll-cloud-setup; if automatic merge is unsafe, ${cloudAttributionFix}`,
  };
  const check = (settings: string) =>
    fixture({
      ...files,
      [cloudSetupPath]: script,
      [cloudClaudeSettingsPath]: settings,
    });
  expect(
    check(JSON.stringify({ attribution: cloudAttribution, hooks })),
  ).toEqual([]);
  for (const attribution of [
    undefined,
    { commit: "" },
    { commit: "", pr: "generated" },
    { commit: "Co-Authored-By: tool", pr: "" },
  ])
    expect(check(JSON.stringify({ attribution, hooks }))).toEqual([
      attributionDrift,
    ]);
}, 15_000);

test("stll-toolchain.json Dependabot ignores cannot claim shared pins", () => {
  const declaration = {
    ecosystem: "npm",
    dependency: "graphql",
    updateTypes: ["version-update:semver-major"],
    reason: "Payload 3 requires graphql ^16.",
  } satisfies DependabotIgnoreDeclaration;
  expect(
    parseToolchainConfiguration({ dependabotIgnores: [declaration] })
      .dependabotIgnores,
  ).toEqual([declaration]);
  expect(() =>
    parseToolchainConfiguration({
      dependabotIgnores: [{ ...declaration, reason: "" }],
    }),
  ).toThrow();
  const configuration = (dependency: string) =>
    fixture({
      "package.json": "{}",
      "stll-toolchain.json": JSON.stringify({
        dependabotIgnores: [{ ...declaration, dependency }],
      }),
    }).filter(({ rule }) => rule === "configuration");
  expect(configuration("graphql")).toEqual([]);
  expect(configuration("oxlint")).toMatchObject([
    { rule: "configuration", path: "stll-toolchain.json" },
  ]);
}, 15_000);

test("historical install declarations must match a tracked install probe", () => {
  const declaration = {
    path: "scripts/offline.sh",
    pin: "1.96.0",
    reason: "Verify retained offline seed",
    tracking: "https://github.com/stella/tooling/issues/123",
    expires: "2099-01-01",
  };
  const config = JSON.stringify({ rustInstallFixtures: [declaration] });
  const source = "rustup toolchain install 1.96.0 --component clippy";
  expect(
    fixture({ "stll-toolchain.json": config, [declaration.path]: source }),
  ).toEqual([]);
  for (const sources of [
    {},
    { "scripts/other.sh": source },
    { [declaration.path]: "rustup toolchain install 1.99.0" },
  ])
    expect(
      fixture({ "stll-toolchain.json": config, ...sources }),
    ).toContainEqual(
      expect.objectContaining({
        rule: "configuration",
        path: "stll-toolchain.json",
        message: expect.stringContaining("must match a tracked"),
      }),
    );
});

test("staged selector declarations cannot use untracked source evidence", () => {
  const selector = "scripts/select-staged.ts";
  const configuration = JSON.stringify({
    formatterStagedSelector: {
      script: selector,
      reason: "Author-written staged paths.",
    },
  });
  const files = {
    "stll-toolchain.json": configuration,
    "lefthook.yml": `pre-commit:\n  commands:\n    format:\n      files: bun ${selector}\n      run: bun fmt --staged {files}\n`,
  };
  expect(fixture(files, { [selector]: "export {};" })).toContainEqual(
    expect.objectContaining({ rule: "configuration", path: selector }),
  );
  expect(
    fixture({ ...files, [selector]: "export {};" }).filter(
      ({ rule }) => rule === "configuration",
    ),
  ).toEqual([]);
});

test("root formatter boundary contents survive the real tracked-input reader", () => {
  const files = {
    "package.json": JSON.stringify({ packageManager: `bun@${toolchain.bun}` }),
    ".prettierrc.yml": "{}\n",
  };
  expect(
    fixture(files).filter(({ path: file }) => file === ".prettierrc.yml"),
  ).toEqual([]);
  expect(
    fixture({ ...files, ".prettierrc.yml": "semi: false\n" }),
  ).toContainEqual(
    expect.objectContaining({
      path: ".prettierrc.yml",
      rule: "formatter-policy",
    }),
  );
});
