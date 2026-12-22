# stella Rust policy

Shared Rust formatting, lint, and Cargo profile templates for stella public
packages.

Cargo cannot import `[lints]`, `[profile]`, or `clippy.toml` from another
package. This directory remains the source of truth. The published
`@stll/oxlint-config` CLI embeds these templates during its build and generates
consumer files; consumers check drift in CI.

## Files

- `rustfmt.toml`: formatting baseline.
- `clippy.toml`: portable disallowed APIs and lint thresholds.
- `cargo-root.toml`: root `Cargo.toml` snippets for single-crate packages.
- `cargo-workspace.toml`: root `Cargo.toml` snippets for workspaces.
- `cargo-config.toml`: `.cargo/config.toml` aliases for local and CI checks
  (`ci-fmt`, `ci-clippy`, `ci-stella-lint`, `ci-test`).

## Recommended Checks

```bash
bunx --no-install stll-rust-policy --check --clippy
cargo ci-stella-lint
cargo test --workspace --all-features --locked
cargo audit
cargo deny check
```

## Adoption

Rust policy generation and `--check` use Bun 1.5's TOML format. Install Bun 1.5
on PATH even when invoking the CLI through Node. Regenerate once and review
the formatting diff before enabling drift checks. Comments are discarded,
whole-valued floats become integers, and unsafe integers fail before writes.

Install `@stll/oxlint-config` and commit `stll-rust-policy.json`:

```json
{ "kind": "single-crate" }
```

For a workspace use `{ "kind": "workspace" }`. Members derive from Cargo's
`workspace.members` (including globs), `workspace.exclude`, and in-tree path
dependencies, including inherited and target-specific dependencies. Root
packages inherit the workspace policy too. Discovery stays inside the repository;
symlinked members and escaping member patterns fail before writes.

Workspace release builds use panic unwinding so native bindings can catch
panics. Cargo runs the tests by default. Projects using nextest can select
`"testRunner": "nextest"` and run both `cargo ci-test` and `cargo ci-test-doc`
to include doctests under the CI profile.

### Several Cargo roots

`--check` reads every `Cargo.toml` tracked by Git and fails, naming each one,
when the policy does not govern it. The root manifest must be tracked. An
untracked manifest is ignored unless it is a workspace member: member discovery
reads the file system, so globs and path dependencies also select untracked
crates. The `single-crate` and `workspace` kinds govern only the root manifest and its
members. For standalone fuzz or benchmark crates, monorepos without a root
manifest, and crates in a subdirectory, use:

```json
{ "kind": "repository" }
```

Cargo roots are derived, never listed: each tracked manifest with a
`[workspace]` table is a workspace root with the members described above, and
every remaining manifest is a single-crate root. A new crate therefore fails
`--check` until `stll-rust-policy` generates its policy. Run `git add` on a new
manifest before generating.

`rustfmt.toml`, `clippy.toml`, and `.cargo/config.toml` are generated once at the
repository root; Cargo, Clippy, and rustfmt find them from parent directories.
Clippy and rustfmt use only the nearest file, so the `repository` kind also
generates the policy into tracked `clippy.toml` and `rustfmt.toml` files (and
their dotted names) between the root and a governed crate. Keep project entries
as exceptions for that file, or delete it to use the root one. Cargo aliases act on the Cargo root of the
current directory: run `cargo ci-clippy` in each root. Exceptions name nested
manifests by path, for example `"file": "fuzz/Cargo.toml"`.

Vendored third-party crates are the only manifests that may stay outside the
policy. Exclude each by its exact path, with a reason:

```json
{
  "kind": "repository",
  "exclusions": [
    {
      "file": "vendor/example/Cargo.toml",
      "reason": "Vendored third-party crate"
    }
  ]
}
```

An exclusion fails when it matches no tracked manifest or names a workspace
member; add such a member to Cargo's `workspace.exclude` first. Git submodules
are separate repositories and need their own check.

### Linting every Cargo root

`--clippy` derives the same roots as `--check`, then runs `cargo fmt -- --check`
and `cargo clippy --workspace --all-targets --all-features --locked -- -D warnings`
in each root's directory, so its own toolchain file and Cargo settings apply. It
continues after a failure, reports every failing root, and exits nonzero. A new
crate is linted without registration. Install Rust with rustfmt and Clippy, and
prepare any generated sources, before one CI step:

```bash
bunx --no-install stll-rust-policy --check --clippy
```

`--clippy` alone neither checks drift nor writes files. The
`check-rust-policy` action runs it with `clippy: "true"`.

Declare a root that cannot use the default command, with a reason:

```json
{
  "kind": "repository",
  "clippy": [
    {
      "file": "apps/example/Cargo.toml",
      "hosts": ["macos", "windows"],
      "features": ["preview"],
      "reason": "Uses native windows; the probe feature fails Clippy by design"
    }
  ]
}
```

`hosts` lists where the root can run (`linux`, `macos`, `windows`); `features`
replaces `--all-features`; `targets` lists Rust target triples, such as
`wasm32-unknown-unknown`, that Clippy also analyzes after its default run. Each
entry needs at least one of the three. Install listed targets first: a missing one
fails the root. An entry that matches no Cargo root fails. On other
hosts the root is listed as `NOT RUN`, and the command still succeeds when the
remaining roots pass, so add a job for it on a listed host:

```bash
bunx --no-install stll-rust-policy --clippy --root apps/example/Cargo.toml
```

`--root` fails when the host cannot run that root. Clippy analyzes Cargo's default
target (the host, unless Cargo's `build.target` selects another) plus the listed
targets. Code compiled only for any other target is not linted.

### Generating and checking

Run from the repository root of a Git checkout:

```bash
bunx --no-install stll-rust-policy
bunx --no-install stll-rust-policy --check
```

`--config <path>` selects another JSON input. `--help` prints usage. Generation
merges policy values into existing Cargo manifests and `.cargo/config.toml`,
and merges `rustfmt.toml` and `clippy.toml`. Other values (dependencies, package
metadata, workspace members/resolver, custom aliases, build settings, and additional
lint rules) remain intact. TOML comments and layout are replaced by canonical
serialization; review the first generated diff before committing it. Missing
Cargo manifests and conflicting workspace member lint tables fail before any
file is written. Outputs must be ordinary files and directories, without links.
`--check` exits nonzero for drift and never writes.

Workspace members receive `[lints] workspace = true`. Remove their local lint
tables first. Shared values are always regenerated; express a project exception
in the input with its reason, rather than editing generated values:

```json
{
  "kind": "single-crate",
  "exceptions": [
    {
      "file": "rustfmt.toml",
      "path": ["edition"],
      "value": "2021",
      "reason": "Keep Rust 2021 formatting until the edition migration"
    }
  ]
}
```

Exceptions replace existing policy leaves of the same value type. For arrays,
`"mode": "append"` adds local entries after the shared values so future template
additions are inherited. Exceptions cannot
add policy paths. Rust 2024 remains the shared baseline. Custom filesystem
wrappers, generated artifacts, and FFI lint exceptions belong in the consuming
repository input or narrowly scoped source attributes.

After setting up Bun, CI can use `stella/tooling/.github/actions/check-rust-policy@<sha>`.
Pin a full tooling commit. To regenerate with the same revision, install its
locked dependencies in a tooling checkout and run
`bun <tooling>/packages/oxlint-config/src/rust-policy-cli.ts` from the consumer root.

Install the stable source checker from an exact tooling commit:

```bash
cargo install --git https://github.com/stella/tooling --rev <sha> --locked stella_source_lint
cargo ci-stella-lint
```

Replace `<sha>` with the adopted tooling commit. The checker enforces the
lowercase product name in string literals; doc comments are excluded.

Use the exact stable Rust pin in `packages/oxlint-config/toolchain.json`.
Optional fuzzing can use `cargo fuzz run <target> -s none` on stable Rust;
ordinary CI retains the deterministic unit and source-lint checks above.

Hawk 0.1.18 builds with the shared stable pin, so it needs no Rust exception.

Generated comments record the exact policy leaves owned by the current release.
Later generation removes those leaves before applying the new template, so
retired policy keys disappear while unrelated values survive. Ownership markers
are validated and Cargo markers cannot name dependencies, package metadata,
workspace membership, resolver, or custom profile tables. Keep these comments
with generated files. The first generation of an unmarked file cannot identify
retired values from older manual copies; review and remove those once at adoption.

The root manifest also records the generated workspace member paths. When
membership, exclusions, or path dependencies change, generation retires owned
lint inheritance in former member manifests while retaining unrelated values.
After full validation, the root records the union of old and current members
before member writes; it drops retired obligations only after those writes.
Interrupted enrollment and cleanup therefore remain recoverable. Former member files still require safe repository paths and their
generated ownership comments; missing former manifests need no cleanup. The
first adoption of a manifest without a member index cannot discover previously
managed members that are already absent from the current workspace.

Cargo member globs include hidden directories. Exclusions are literal path
prefixes with directory boundaries; literal member paths override them, while
glob-expanded members remain subject to exclusions. Every selected member
directory must contain a manifest; missing manifests fail before writes.
Traversal checks ancestor directories without reading non-member manifests.
