#!/bin/sh
# Regenerate after editing either notification module and update the HTML bundle version.
set -eu
cd "$(dirname "$0")"
npm exec --yes --package=terser@5.44.1 -- terser staff-push.js staff-notifications.js \
  --compress --mangle --comments false --output school-notifications.bundle.js
