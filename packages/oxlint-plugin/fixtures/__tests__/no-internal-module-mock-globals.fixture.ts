// `no-internal-module-mock` on the undeclared `jest` and `vi` globals a test
// runner provides.

// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
jest.mock("./dependency", () => ({}));
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
vi.doMock("@stll/oxlint-config", () => ({}));
// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
globalThis.vi.mock("./dependency", () => ({}));

// oxlint-disable-next-line no-internal-module-mock/no-internal-module-mock
jest.unmock("node:fs").mock("./dependency", () => ({}));

// Allowed: an installed package.
jest.mock("oxc-parser", () => ({}));
