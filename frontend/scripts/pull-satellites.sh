#!/usr/bin/env bash
# Copies the published satellites payload from the production R2 bucket into
# Wrangler's local R2 bucket. There, scripts/serve-functions.sh serves it
# through functions/v2/satellites.ts, the same Pages Function as production.
#
# Usage, from the repo root or frontend/:
#   npm run pull-satellites
#   npm run pull-satellites -- path/to/payload.pb.gz
# With a file, the script loads that payload instead of downloading one. To
# test a .proto change before publishing it, build a payload from backend/:
#   python -m publish --input omm.json --output payload.pb.gz
set -euo pipefail

# npm runs scripts from frontend/, so resolve a relative path from where you
# ran npm (INIT_CWD) before changing folders.
source_file=""
if [[ $# -gt 0 ]]; then
  source_file="$(cd "${INIT_CWD:-$PWD}" && realpath "$1")"
fi

cd "$(dirname "$0")/.."
source scripts/pages-env.sh

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

if [[ -n "$source_file" ]]; then
  cp "$source_file" "$tmp/download"
else
  npx wrangler r2 object get "$BUCKET/$KEY" --remote \
    --file "$tmp/download"
fi

# Wrangler decompresses the object on download, so compress it again unless it's
# already gzipped.
if [[ "$(head -c 2 "$tmp/download" | xxd -p)" == "1f8b" ]]; then
  mv "$tmp/download" "$tmp/$KEY"
else
  gzip -9 -n -c "$tmp/download" > "$tmp/$KEY"
fi

# Set the same headers that backend/publish.py sets on upload.
npx wrangler r2 object put "$BUCKET/$KEY" --local --file "$tmp/$KEY" \
  --content-type application/x-protobuf --content-encoding gzip
