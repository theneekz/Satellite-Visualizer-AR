# Production Pages settings that the local scripts copy, so the local Pages
# Function runs like production. Sourced by the other scripts in this folder.
#
# To check them against production, run from a scratch folder:
#   npx wrangler pages download config satellite-visualizer-ar
# (The R2 bucket also appears in .github/workflows/publish-satellites.yml.)

# The R2 bucket that backend/publish.py uploads to.
BUCKET="satviz-data"
# The object in that bucket that functions/v2/satellites.ts serves.
KEY="satellites.pb.gz"
# The binding name that functions/v2/satellites.ts reads as env.SATELLITES.
BINDING="SATELLITES"
COMPATIBILITY_DATE="2026-10-21"
