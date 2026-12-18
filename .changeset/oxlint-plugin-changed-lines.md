---
"@stll/oxlint-plugin": minor
---

Add a changed-lines scope for every rule: rules listed in `settings.stll.changedLines.rules` report only on lines that differ from the merge base with `base` (or `STLL_LINT_BASE`), and untracked files and `alwaysEnforce` path prefixes stay fully checked. `STLL_LINT_FULL_SCOPE` widens the listed rules to every line. A missing base, a missing merge base or malformed settings fail the lint run.
