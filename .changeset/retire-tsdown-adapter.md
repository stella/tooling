---
"@stll/oxlint-config": major
---

Remove the tsdown adapter from `stll-publish-contract`. Packages using tsdown
must migrate to a supported build before upgrading. For ESM libraries, use
the documented Bun build command with explicit entries and declarations.
Regenerate `publish-contract.json` with `stll-publish-contract --write` and
review the emitted targets.

The Vite adapter now checks Rolldown's native plugin version and the manifest
callback against the installed Vite pipeline. Nuxt support is unchanged.
