#!/bin/sh
# Regenerate the Reports Center bundle after changing any of its source modules.
set -eu
cd "$(dirname "$0")"
# Update the bundle URL in index.html when the content changes.
npm exec --yes --package=terser@5.44.1 -- terser \
  activity-log.js school-family.js school-radio.js school-audit.js school-backup.js noor-import.js \
  --compress --mangle --comments false --output school-reports.bundle.js
