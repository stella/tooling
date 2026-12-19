import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

import packageJson from "../package.json";
import {
  lockfileManifestDrift,
  syncWorkspaceVersions,
} from "./lib/bun-lock-workspace-versions";

const publishablePackageFiles = async (): Promise<string[]> => {
  const packageDirectory = new URL("../packages/", import.meta.url);
  const entries = await readdir(packageDirectory, { withFileTypes: true });
  const packageFiles: string[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    const manifest: unknown = await Bun.file(
      new URL(`./${entry.name}/package.json`, packageDirectory),
    )
      .json()
      .catch(() => null);
    if (typeof manifest !== "object" || manifest === null) continue;
    if ("private" in manifest && manifest.private === true) continue;
    if (!("publishConfig" in manifest)) continue;

    packageFiles.push(`packages/${entry.name}/package.json`);
  }

  return packageFiles.sort();
};

const fixture = `{
  "lockfileVersion": 1,
  "workspaces": {
    "packages/core": {
      "name": "@stll/core",
      "version": "1.0.0",
      "dependencies": { "version": "do-not-touch" },
    },
    "packages/escaped\\u002dname": { "version": "2.0.0" },
  },
  "packages": [{ "version": "also-do-not-touch" }],
}\n`;

describe("bun.lock workspace self-version synchronization", () => {
  test("changes only the exact workspace version string spans", () => {
    const result = syncWorkspaceVersions(
      fixture,
      new Map([
        ["packages/core", "1.1.0"],
        ["packages/escaped-name", "2.1.0"],
      ]),
    );

    expect(result.mismatches).toHaveLength(2);
    expect(result.text).toBe(
      fixture
        .replace('"version": "1.0.0"', '"version": "1.1.0"')
        .replace('"version": "2.0.0"', '"version": "2.1.0"'),
    );
    expect(result.text).toContain('"version": "do-not-touch"');
    expect(result.text).toContain('"version": "also-do-not-touch"');
  });

  test("version-up/version-down is byte-identical", () => {
    const up = syncWorkspaceVersions(
      fixture,
      new Map([["packages/core", "1.1.0"]]),
    ).text;
    const down = syncWorkspaceVersions(
      up,
      new Map([["packages/core", "1.0.0"]]),
    ).text;

    expect(down).toBe(fixture);
  });

  test("refuses to invent missing workspace structure", () => {
    const result = syncWorkspaceVersions(
      fixture,
      new Map([["packages/missing", "1.0.0"]]),
    );

    expect(result.text).toBe(fixture);
    expect(result.mismatches).toEqual([
      { workspace: "packages/missing", expected: "1.0.0", actual: null },
    ]);
  });

  test("release versioning cannot delete or regenerate bun.lock", () => {
    const command = packageJson.scripts["changeset:version"];

    expect(command).not.toMatch(/\brm\b/);
    expect(command).toContain("check-lockfile-workspace-versions.ts --write");
    expect(command).toEndWith("bun install --frozen-lockfile");
  });

  test("automatic publishing only uses Changesets release signals", async () => {
    const publishWorkflow = await Bun.file(
      new URL("../.github/workflows/publish.yml", import.meta.url),
    ).text();
    const pushTrigger = publishWorkflow.slice(
      0,
      publishWorkflow.indexOf("  workflow_dispatch:"),
    );

    expect(pushTrigger).toContain("packages/*/CHANGELOG.md");
    expect(pushTrigger).not.toContain("package.json");
  });

  test("central publisher receives every publishable package", async () => {
    const publishWorkflow = await Bun.file(
      new URL("../.github/workflows/publish.yml", import.meta.url),
    ).text();
    const releaseJob = publishWorkflow.slice(
      publishWorkflow.indexOf("  release:"),
    );
    const packageBlock = releaseJob.match(
      /package-files: \|\n(?<packageFiles>(?: {8}packages\/[^\n]+\n)+)/u,
    );

    const packageFilesBlock = packageBlock?.groups?.["packageFiles"];
    expect(packageFilesBlock).toBeDefined();
    if (packageFilesBlock === undefined)
      throw new Error("Missing publishable package block");
    const packageFiles = packageFilesBlock
      .trim()
      .split("\n")
      .map((line) => line.trim())
      .sort();

    expect(packageFiles).toEqual(await publishablePackageFiles());
  });

  test("every discovered package runs its declared build before packing", async () => {
    const publishWorkflow = await Bun.file(
      new URL("../.github/workflows/publish.yml", import.meta.url),
    ).text();
    const packJob = publishWorkflow.slice(
      publishWorkflow.indexOf("  pack:"),
      publishWorkflow.indexOf("  release:"),
    );

    expect(packJob).toMatch(/bun run build\s[\s\S]*npm pack/u);
    const builds = packageJson.scripts.build.split(" && ");
    for (const file of await publishablePackageFiles()) {
      const url = new URL(`../${file}`, import.meta.url);
      const manifest: unknown = await Bun.file(url).json();
      if (
        typeof manifest !== "object" ||
        manifest === null ||
        !("name" in manifest) ||
        typeof manifest.name !== "string"
      ) {
        throw new TypeError(file);
      }
      if (
        "scripts" in manifest &&
        typeof manifest.scripts === "object" &&
        manifest.scripts !== null &&
        "build" in manifest.scripts
      ) {
        expect(builds).toContain(`bun --filter ${manifest.name} build`);
      }
    }
    expect(packJob).not.toContain('if [[ "$PACKAGE" ==');
  });

  test("release caller can verify and download package artifacts", async () => {
    const publishWorkflow = await Bun.file(
      new URL("../.github/workflows/publish.yml", import.meta.url),
    ).text();
    const releaseJob = publishWorkflow.slice(
      publishWorkflow.indexOf("  release:"),
    );

    expect(releaseJob).toContain("actions: read");
    expect(releaseJob).toContain(
      "github.ref == 'refs/heads/main'\n      && (github.event_name == 'push' || inputs.publish_to_npm)",
    );
    expect(releaseJob.indexOf("actions: read")).toBeLessThan(
      releaseJob.indexOf("uses: stella/.github/"),
    );
  });

  test("manual recovery binds prior artifacts without replacing the build checkout", async () => {
    const publishWorkflow = await Bun.file(
      new URL("../.github/workflows/publish.yml", import.meta.url),
    ).text();

    expect(publishWorkflow).toContain("artifact_run_id:");
    expect(publishWorkflow).toContain("source_ref:");
    expect(publishWorkflow).not.toContain(
      "ref: ${{ inputs.source_ref || github.sha }}",
    );
    expect(publishWorkflow).toContain(
      "artifact-run-id: ${{ inputs.artifact_run_id || '' }}",
    );
    expect(publishWorkflow).toContain(
      "source-ref: ${{ inputs.source_ref || '' }}",
    );
  });
});

// The #300 release: Changesets rewrote test-kit's `@stll/time` spec and a peer
// range changed, and `bun install --frozen-lockfile` passed on the stale lock.
const releasedManifests = new Map<string, Record<string, unknown>>([
  ["", { name: "root", version: "0.0.0", trustedDependencies: [] }],
  [
    "packages/test-kit",
    {
      name: "@stll/test-kit",
      version: "0.7.0",
      dependencies: { "@stll/time": "0.5.1" },
      peerDependencies: { "drizzle-orm": ">=1 <2", vite: "8.3.7 || 8.4.1" },
      peerDependenciesMeta: { vite: { optional: true } },
    },
  ],
]);
const staleLockfile = {
  workspaces: {
    "": { name: "root" },
    "packages/test-kit": {
      name: "@stll/test-kit",
      version: "0.7.0",
      dependencies: { "@stll/time": "0.5.0" },
      peerDependencies: { "drizzle-orm": ">=1 <2", vite: "8.3.7" },
      optionalPeers: ["vite"],
    },
  },
};

describe("bun.lock recorded manifest fields", () => {
  test("reports workspace dependency specs, peer ranges and root metadata", () => {
    expect(
      lockfileManifestDrift({
        lockfile: staleLockfile,
        manifests: releasedManifests,
      }).map(({ workspace, field }) => `${workspace ?? "bun.lock"} ${field}`),
    ).toEqual([
      "packages/test-kit dependencies",
      "packages/test-kit peerDependencies",
      "bun.lock trustedDependencies",
    ]);
  });

  test("a lockfile that records every manifest field has no drift", () => {
    const current = {
      workspaces: {
        "": { name: "root" },
        "packages/test-kit": {
          ...staleLockfile.workspaces["packages/test-kit"],
          dependencies: { "@stll/time": "0.5.1" },
          peerDependencies: { "drizzle-orm": ">=1 <2", vite: "8.3.7 || 8.4.1" },
        },
      },
      trustedDependencies: [],
    };
    expect(
      lockfileManifestDrift({
        lockfile: current,
        manifests: releasedManifests,
      }),
    ).toEqual([]);
    expect(
      lockfileManifestDrift({
        lockfile: {
          ...current,
          workspaces: {
            ...current.workspaces,
            "packages/test-kit": {
              ...current.workspaces["packages/test-kit"],
              optionalPeers: [],
            },
          },
        },
        manifests: releasedManifests,
      }).map(({ field }) => field),
    ).toEqual(["optionalPeers"]);
  });

  const driftFields = (
    manifest: Record<string, unknown>,
    lockfile: Record<string, unknown>,
  ) =>
    lockfileManifestDrift({
      lockfile: { workspaces: { "": { name: "root" } }, ...lockfile },
      manifests: new Map([["", { name: "root", ...manifest }]]),
    }).map(({ field }) => field);

  test("an empty map matches the field Bun leaves out", () => {
    expect(
      driftFields(
        { dependencies: {}, overrides: {}, patchedDependencies: {} },
        {},
      ),
    ).toEqual([]);
    expect(
      driftFields(
        {},
        { workspaces: { "": { name: "root", dependencies: {} } } },
      ),
    ).toEqual([]);
    expect(driftFields({ overrides: { a: "1.0.0" } }, {})).toEqual([
      "overrides",
    ]);
  });

  test("map key order does not count", () => {
    expect(
      driftFields(
        { devDependencies: { a: "1.0.0", b: "2.0.0" } },
        {
          workspaces: {
            "": { name: "root", devDependencies: { b: "2.0.0", a: "1.0.0" } },
          },
        },
      ),
    ).toEqual([]);
  });

  test("workspace protocol specs compare verbatim", () => {
    const manifest = { devDependencies: { "@stll/config": "workspace:*" } };
    expect(
      driftFields(manifest, {
        workspaces: { "": { name: "root", ...manifest } },
      }),
    ).toEqual([]);
    expect(
      driftFields(manifest, {
        workspaces: {
          "": {
            name: "root",
            devDependencies: { "@stll/config": "workspace:^" },
          },
        },
      }),
    ).toEqual(["devDependencies"]);
  });

  test("trusted dependencies compare as a set", () => {
    expect(
      driftFields(
        { trustedDependencies: ["esbuild", "@biomejs/biome"] },
        { trustedDependencies: ["@biomejs/biome", "esbuild"] },
      ),
    ).toEqual([]);
    expect(
      driftFields(
        { trustedDependencies: ["esbuild", "@biomejs/biome"] },
        { trustedDependencies: ["esbuild"] },
      ),
    ).toEqual(["trustedDependencies"]);
  });

  test("this repository's bun.lock records every workspace manifest", async () => {
    const root = new URL("..", import.meta.url).pathname;
    const manifests = new Map<string, Record<string, unknown>>([
      ["", await Bun.file(join(root, "package.json")).json()],
    ]);
    for (const entry of await readdir(join(root, "packages"), {
      withFileTypes: true,
    })) {
      const manifest = Bun.file(
        join(root, "packages", entry.name, "package.json"),
      );
      if (entry.isDirectory() && (await manifest.exists()))
        manifests.set(`packages/${entry.name}`, await manifest.json());
    }
    expect(
      lockfileManifestDrift({
        lockfile: Bun.JSONC.parse(
          await Bun.file(join(root, "bun.lock")).text(),
        ),
        manifests,
      }),
    ).toEqual([]);
  });
});
