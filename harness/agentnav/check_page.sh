#!/bin/bash
# Typecheck, lint and build one hand-written page on the plain scaffold, in scratch. No browser.
# Usage: harness/agentnav/check_page.sh <spec> <dir with App.tsx [App.css]>
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd); spec=$1; src=$(cd "$2" && pwd)
key=$(sha256sum "$ROOT/systems/none/scaffold/package-lock.json" | cut -c1-12)
ws=$(mktemp -d <workdir>/spike-nav/tmp/check-XXXX)
cp -r "$ROOT/systems/none/scaffold/." "$ws/"; cp -r "$ROOT/specs/$spec/data" "$ws/src/api"
cp "$src"/App.* "$ws/src/"; cp -al <workdir>/.cache/none-$key/node_modules "$ws/node_modules"
cd "$ws"; for s in typecheck lint build; do echo "== $s"; npm run -s $s 2>&1 | tail -20; done; rm -rf "$ws"
