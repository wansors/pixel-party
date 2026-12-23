#!/usr/bin/env bash
# Server/shared test runner: every suite in one `bun test --parallel` run (Bun 1.5+). The worker
# processes give each file a fresh global, its own copy of every module and a restored process.env, and
# close the sockets it left open, so the WS suites (which set ALLOWED_ORIGINS, BASE_PATH… before
# importing config, read once per module load) need no process of their own. Do NOT run root `bun test`
# (it would load Phaser -> `window is not defined`); server tests stay path-scoped.
#
# Usage: bash scripts/test-server.sh   (also: bun run test)
set -euo pipefail

shopt -s nullglob globstar
TESTS=(
  apps/server/src/**/*.test.ts
  apps/server/test/*.test.ts
  packages/shared/src/**/*.test.ts
  scripts/*.test.ts
)

if [[ ${#TESTS[@]} -eq 0 ]]; then
  echo "no server/shared test suites found — nothing to run."
  exit 0
fi

bun test --parallel "${TESTS[@]}"
