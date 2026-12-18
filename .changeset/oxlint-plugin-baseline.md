---
"@stll/oxlint-plugin": minor
---

Add a lint baseline for every rule: `settings.stll.baseline.file` names a repository-relative JSON file of `{ rule, file, count, reason }` rows. A listed file may keep up to `count` hits of the rule, each further hit is reported, and a row above the hits that remain is reported so counts only go down. A missing or malformed file, a row for a missing file or an unknown rule, a rule also scoped to changed lines, and an unknown key under `settings.stll` fail the lint run.

Add the `stll-lint-baseline check --base <ref>` command for CI. It fails when a row was added or its count rose since the merge base with `<ref>`, unless the run passes `--allow-increase` and the row's reason changed beyond whitespace in the same diff, and when the oxlint config does not run a row's rule on the row's file or a rule there reads a different baseline. The merge base's rows come from the baseline its own config names, so moving the file keeps them; a baseline that config names but the merge base lacks fails the check, and the check adopts a new baseline only when no config at the merge base names one. Both configs are read without running them: a module config must give `settings.stll.baseline.file` as a string literal in its default export. Paths and refs starting with `-`, including `STLL_LINT_BASE`, are refused.
