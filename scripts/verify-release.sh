#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Neither CI nor Publish may reuse outputs from an earlier build.
rm -rf packages/oxlint-config/dist packages/oxlint-plugin/dist packages/time/dist packages/test-kit/dist
bun run build
bun run check:lockfile-versions
bun run check:registry-versions
# Lint fixtures deliberately contain type errors. The lint script runs
# these separately, retaining type-aware rules across both passes.
bun lint --no-script --doctor -c oxlint.config.ts
bun run lint
bun run test
bun run publint
