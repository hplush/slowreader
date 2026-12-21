#!/bin/sh
# A wrapper over svelte-check to call it from root

set -e

cd web/

./node_modules/.bin/svelte-check --incremental --tsconfig ./tsconfig.svelte-check.json \
  --compiler-warnings debug_tag_deprecated:error
cd ..
