---
"@stll/oxlint-config": minor
---

Add `stll-rust-policy --clippy`: it runs the format check and Clippy in every
Cargo root the policy governs, reports each failure, and lists roots the current
host cannot run. Optional `clippy` entries in `stll-rust-policy.json` limit one
root to named hosts or features, or add target triples, with a reason; `--root` runs a single root.
