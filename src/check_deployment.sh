#!/usr/bin/env bash
# Build the deployment output and verify the generated JavaScript parses.
set -euo pipefail

python src/build_web.py
node --check docs/sw.js
node --check docs/app.js
