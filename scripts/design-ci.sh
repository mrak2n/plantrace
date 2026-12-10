#!/usr/bin/env bash
set -euo pipefail
mkdir -p evidence
tmp=$(mktemp -d)
npm install --prefix "$tmp" --no-fund --no-audit playwright@1.62.1
NODE_PATH="$tmp/node_modules" CHROME_BIN="$(command -v google-chrome)" node tests/browser.cjs
python tests/export.py
