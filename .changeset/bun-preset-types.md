---
"@stll/oxlint-config": major
---

Use the exported `LintConfig` for portable preset declarations. The preset owns its configuration types and accepts plugin rule options, which Bun validates at lint time. The workspace no longer installs oxlint or oxlint-tsgolint.
