#!/usr/bin/env bash
# Rebuild only the deployment targets whose inputs or committed outputs changed.
# The base ref is supplied by the pull_request event, not by PR code.
set -euo pipefail

base=${1:?Expected the pull request base commit}
git fetch --no-tags --depth=1 origin "$base"

if ! git diff --quiet "$base" HEAD -- \
    src/build_web.py src/data src/asset-manifest.json src/search-asset-manifest.json \
    docs/data docs/dictionary-manifest.json morphology; then
    python src/build_web.py --target data
fi

if ! git diff --quiet "$base" HEAD -- \
    VERSION LICENSE package.json package-lock.json vite.config.mjs tsconfig.json \
    src ':!src/README.md' ':!src/REACT_MIGRATION.md' ':!src/data/**' ':!src/asset-manifest.json' ':!src/search-asset-manifest.json' \
    docs ':!docs/data/**' ':!docs/dictionary-manifest.json'; then
    python src/build_web.py --target app
fi

git diff --exit-code -- docs
test -z "$(git status --porcelain --untracked-files=all -- docs)"
node --check docs/sw.js
node --check docs/app.js
