---
"@stll/oxlint-plugin": minor
---

Add the `no-internal-module-mock` plugin to `testStatePluginSpecifiers` and `testStateRules`. It reports a module mock (`mock.module` of `bun:test`; `mock` and `doMock` on `jest` and `vi`; Jest's `setMock` and `unstable_mockModule`) of a relative or absolute path, of a package that resolves outside every `node_modules` directory (a workspace package), and of any specifier that is neither a runtime builtin nor an installed package, including a computed one. Mocks of runtime builtins and installed packages stay allowed. Pass the dependency to the code under test as a parameter or a factory seam instead.
