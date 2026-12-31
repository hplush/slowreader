#!/bin/bash
# Prepare new version for scripts/release.sh: move unreleased-changes/
# to CHANGELOG.md, update the version, translate new texts, and commit it.
#
# Run it in Dev Container, because it needs Node.js and the agent.

set -euo pipefail
export LC_ALL=C

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

error() {
  printf '\033[31m%s\033[0m\n' "$1" >&2
  exit 1
}

if [ "${1:-}" = "fix" ]; then
  BRANCH=release
elif [ -z "${1:-}" ]; then
  BRANCH=main
else
  error "Usage: pnpm prepare-release [fix]"
fi
if [ "$(git -C "$ROOT" branch --show-current)" != "$BRANCH" ]; then
  error "Switch to $BRANCH branch"
fi

# MAJOR.DATE.PATCH
VERSION=$(sed -n "s/^export const VERSION = '\(.*\)'$/\1/p" "$ROOT/api/index.ts")
if git -C "$ROOT" rev-parse -q --verify "refs/tags/$VERSION" > /dev/null; then
  if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
    error "Commit or stash changes first"
  fi

  IFS=. read -r MAJOR DATE PATCH <<< "$VERSION"
  if [ "$BRANCH" = "release" ]; then
    VERSION="$MAJOR.$DATE.$((PATCH + 1))"
  else
    VERSION="$MAJOR.$(date -u +%Y%m%d).0"
    if git -C "$ROOT" rev-parse -q --verify "refs/tags/$VERSION" > /dev/null; then
      error "$VERSION was already released, use pnpm prepare-release fix"
    fi
    # Changelog takes CVEs fixed by dependencies from the SBOM of staging
    echo "Waiting for staging to deploy $(git -C "$ROOT" rev-parse --short HEAD)"
    until [ "$(curl -fsS https://dev.slowreader.app/manifest.json | jq -r .commit)" \
      = "$(git -C "$ROOT" rev-parse HEAD)" ]; do
      sleep 15
    done
  fi

  "$ROOT/scripts/changelog.sh" "$VERSION" "$WORK/changes.md"
  echo
  read -r -p "Prepare $VERSION with these changes? [y/N] " ANSWER
  [ "$ANSWER" = "y" ] || exit 1

  {
    echo "# Change Log"
    echo
    cat "$WORK/changes.md"
    tail -n +2 "$ROOT/CHANGELOG.md"
  } > "$WORK/CHANGELOG.md"
  cp "$WORK/CHANGELOG.md" "$ROOT/CHANGELOG.md"
  find "$ROOT/unreleased-changes" -name '*.md' ! -name README.md -delete
  sed -i.bak "s/^export const VERSION = '.*'$/export const VERSION = '$VERSION'/" \
    "$ROOT/api/index.ts"
  rm "$ROOT/api/index.ts.bak"
else
  echo "$VERSION is not released yet, continue its preparation"
fi

cd "$ROOT"
node --no-experimental-webstorage ./scripts/translate.ts

while true; do
  echo
  echo "Check changes in the editor and pictures in .translations/"
  read -r -p "Commit them? [y/N] " ANSWER
  [ "$ANSWER" = "y" ] || exit 1
  if node ./scripts/check-translations.ts --strict; then break; fi
done

git add -A
if [ "$BRANCH" = "release" ]; then
  git commit -m "Release $VERSION version"
  echo "Run ./scripts/release.sh fix outside Dev Container"
else
  # The release commit is made by release.sh, when it knows the demo image
  git commit -m "Prepare $VERSION release"
  echo "Run ./scripts/release.sh outside Dev Container"
fi
