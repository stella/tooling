---
"@stll/oxlint-config": major
---

`stll-rust-policy --check` covers every tracked `Cargo.toml`. A manifest that
the configured Cargo root does not govern now fails the check. Existing
`single-crate` and `workspace` inputs remain valid when they cover every
manifest. Otherwise set `"kind": "repository"`, which derives all Cargo roots
from the tracked manifests, and run `stll-rust-policy`. List vendored
third-party manifests under `exclusions` with a reason. `--check` must run at the
root of a Git checkout.
