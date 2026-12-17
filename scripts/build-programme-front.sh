#!/bin/sh
# Private renderer. Publish with wrangler deploy -c wrangler.front.toml --minify
# and bind as FRONT_RENDERER on the existing membership Worker.
set -eu
UGT_FRONT_RENDERER=true npm run cf:build
mkdir -p .open-next/front-assets/_next .open-next/front-assets/events
cp -R .open-next/assets/_next/static .open-next/front-assets/_next/
cp public/events/mr-miss-uon-2026.jpg .open-next/front-assets/events/
