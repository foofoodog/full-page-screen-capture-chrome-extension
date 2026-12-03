#!/usr/bin/env bash
set -euo pipefail

rm -f full-page-screen-capture.zip
zip -rq full-page-screen-capture.zip \
  manifest.json \
  background.js \
  popup.html \
  popup.js \
  options.html \
  options.js \
  result.html \
  result.js \
  editor.js \
  editor.css \
  api.js \
  page.js \
  icon-999.png \
  icon16-999.png \
  icon48-999.png \
  icon128-999.png \
  LICENSE \
  README.md
