#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

echo "[xhs-cli] installing npm dependencies"
npm install

if [[ "${OSTYPE:-}" == linux* ]]; then
  echo "[xhs-cli] installing Chromium with Playwright (Linux)"
  npx playwright install chromium || true
else
  echo "[xhs-cli] installing Chromium with Playwright"
  npx playwright install chromium || true
fi

echo "[xhs-cli] building"
npm run build

echo "[xhs-cli] done"
