#!/bin/sh
# Rebuild app.js after editing anything in src/
cd "$(dirname "$0")" && npx --yes esbuild@0.25.0 src/main.js --bundle --minify --format=iife --outfile=app.js
