// Passive regression fixture for `no-internal-module-mock`: each
// `oxlint-disable-next-line` suppresses a mock the rule MUST flag. Package
// placement reads this repository's install: `@stll/oxlint-config` is a
// workspace package, `oxc-parser` and `@oxlint/plugins` are installed ones.

import { jest as globalsJest } from "@jest/globals";
import * as bt from "bun:test";
import { jest, mock, mock as fake, vi } from "bun:test";
import { mock as unrelated } from "other-library";
import { vi as vitestVi, vitest } from "vitest";

declare const target: string;
const factory = () => ({});

// Mocks written above their import still bind to it: imports are hoisted.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void hoisted.module("./dependency", factory);
import { mock as hoisted } from "bun:test";

// Paths.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("../sibling.ts", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("..", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("/srv/app/src/env.ts", factory);

// Workspace packages, by name and by subpath.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("@stll/oxlint-config", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("@stll/oxlint-config/dependabot", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("@stll/oxlint-plugin", factory);

// Specifiers the rule cannot place: path aliases, a subpath import, a
// package not installed here, a dot segment and a bare scope.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("@/lib/analytics", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("~/env", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("#internal/env", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("fixture-package-not-installed", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("oxc-parser/../../src/env", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module("@oxlint", factory);

// Computed specifiers.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module(target, factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module(`./${target}`, factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module(...["./dependency"], factory);

// Every way to reach `mock.module`.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void fake.module("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void bt.mock.module("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock, typescript/dot-notation -- the computed key is the case under test
void mock["module"]("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock, typescript/no-unnecessary-condition -- the optional call is the case under test
void mock.module?.("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock, typescript/no-unnecessary-condition -- the optional member is the case under test
void mock?.module("./dependency", factory);
// oxlint-disable-next-line typescript/unbound-method -- the local read is the case under test
const { module: mockModule } = mock;
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mockModule("./dependency", factory);
const boundModule = mock.module.bind(mock);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void boundModule("./dependency", factory);
// A pre-bound argument hides the module, whatever the call passes.
const preBound = mock.module.bind(mock, "./dependency");
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void preBound("oxc-parser", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module.call(mock, "./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module.apply(mock, ["./dependency", factory]);
declare const mockArguments: [string, () => object];
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module.apply(mock, mockArguments);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock, typescript/unbound-method -- the sequence callee is the case under test
void (0, mock.module)("./dependency", factory);
// Spread `.bind` arguments may fix the module.
const spreadBound = mock.module.bind(mock, ...["./dependency"]);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void spreadBound("oxc-parser", factory);
const spreadBoundAll = mock.module.bind(...([mock, "./dependency"] as const));
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void spreadBoundAll("oxc-parser", factory);
// A local that may hold a bound mock hides the module on every call.
declare const condition: boolean;
// oxlint-disable-next-line typescript/unbound-method -- the unbound alias is the case under test
let maybeBound = mock.module;
if (condition) maybeBound = mock.module.bind(mock, "./dependency");
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void maybeBound("oxc-parser", factory);
// A leading spread moves the module argument of `.call` and `.apply`.
declare const head: [typeof mock];
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module.call(...head, "oxc-parser", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void mock.module.apply(...[mock, ["oxc-parser", factory]] as const);

// The Jest and Vitest spellings of a module mock.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void jest.mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void jest.doMock("./dependency");
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void vi.mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void vi.doMock("@stll/oxlint-config", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void bt.jest.mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void vitestVi.mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void vitest.mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void globalsJest.mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void globalsJest.setMock("./dependency", {});
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void globalsJest.unstable_mockModule("./dependency", factory);

// Chained calls on `jest`, which its methods return.
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void jest.mock("node:fs", factory).mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void jest.unmock("node:fs").doMock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void jest.resetModules().mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void bt.jest.doMock("node:fs").mock("./dependency", factory);
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
void globalsJest.setMock("node:fs", {}).mock("./dependency", factory);

// Allowed: runtime builtins.
void mock.module("node:fs", factory);
void mock.module("fs/promises", factory);
void mock.module("bun:sqlite", factory);
void mock.module("bun", factory);
void jest.mock("node:child_process", factory);

// Allowed: installed packages, scoped and with a subpath.
void mock.module("oxc-parser", factory);
void mock.module("@oxlint/plugins", factory);
void vi.mock("oxc-parser/package.json", factory);
void mock.module.call(mock, "oxc-parser", factory);
void mock.module.apply(mock, ["node:fs", factory]);
void jest.mock("node:fs", factory).mock("oxc-parser", factory);

// Allowed: calls that are no module mock.
void jest.unmock("./dependency");
void mock(() => "a function mock");
void unrelated.module("./dependency", factory);
const registry = { module: (name: string): string => name };
void registry.module("./dependency");
