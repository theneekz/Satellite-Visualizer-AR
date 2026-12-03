#!/usr/bin/env bash
# Runs the Pages Functions in functions/ on http://localhost:8000 with the
# local R2 bucket bound like production. Run: npm run functions (or npm run dev
# from the repo root, which also starts Vite). Fill the local bucket first with
# npm run pull-satellites.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/pages-env.sh

# Wrangler stores the local bucket in .wrangler/state.
exec npx wrangler pages dev public --port 8000 \
  --compatibility-date "$COMPATIBILITY_DATE" \
  --r2 "$BINDING=$BUCKET"
