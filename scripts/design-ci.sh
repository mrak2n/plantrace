#!/usr/bin/env bash
set -euo pipefail
mkdir -p evidence
tmp=$(mktemp -d)
npm install --prefix "$tmp" --no-fund --no-audit playwright@1.62.1 aact@3.0.0-beta.29 prettier@3
export PATH="$tmp/node_modules/.bin:$PATH"
prettier --check frontend/core.js frontend/prototype/{editor.js,style.css} tests/*.cjs api/server.cjs scripts/score.cjs aact.config.ts
aact check
aact check --json > evidence/aact.json
aact model --json > evidence/model.json
python -m openapi_spec_validator api/openapi.yaml
python database/check.py
curl -fsSL --retry 3 https://repo.maven.apache.org/maven2/net/sourceforge/plantuml/plantuml/1.2025.4/plantuml-1.2025.4.jar -o "$tmp/plantuml.jar"
echo "1e7964277a6c3907c640af5d584364d42a2ec86aae7d608ea52d2f45fb281c13  $tmp/plantuml.jar" | sha256sum -c -
java -Djava.awt.headless=true -jar "$tmp/plantuml.jar" -Playout=smetana -failfast2 -tsvg -o "$PWD/evidence" docs/architecture/*.puml docs/use-cases/*.puml
test "$(find evidence -name '*.svg' | wc -l)" -eq 5
NODE_PATH="$tmp/node_modules" CHROME_BIN="$(command -v google-chrome)" node tests/browser.cjs
python tests/export.py
python scripts/summary.py results.jsonl
