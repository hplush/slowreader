#!/bin/bash
# Check that two builds of release APK are the same.

set -e
shopt -s inherit_errexit

GOOD='\033[0;32m\033[1m'
BAD='\033[0;31m\033[1m'
NOTE='\033[0;90m'
NC='\033[0m'

cd "$(dirname "$0")/.."
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

export GRADLE_RO_DEP_CACHE="${GRADLE_USER_HOME:-$HOME/.gradle}/caches"

build() {
  mkdir -p "$1"
  git ls-files -z --cached --others --exclude-standard \
    android web/public/icon-512.png | tar -c --null -T - | tar -x -C "$1"
  if ! gradle assembleRelease --project-dir "$1/android" \
    --gradle-user-home "$1/home" --no-build-cache --no-daemon --quiet \
    > "$1/log" 2>&1; then
    cat "$1/log" >&2
    exit 1
  fi
  sha256sum "$1/android/build/outputs/apk/release/slowreader-release-unsigned.apk" |
    cut -d ' ' -f 1 > "$1/checksum"
}

echo 'Building two APKs'
build "$WORK/first" &
FIRST_PID=$!
build "$WORK/another/second" &
SECOND_PID=$!
FAILED=''
wait "$FIRST_PID" || FAILED=1
wait "$SECOND_PID" || FAILED=1
if [ -n "$FAILED" ]; then
  exit 1
fi
FIRST=$(cat "$WORK/first/checksum")
SECOND=$(cat "$WORK/another/second/checksum")

if [ "$FIRST" = "$SECOND" ]; then
  echo -e "${GOOD}Builds are the same${NC}"
  echo -e "${NOTE}$FIRST${NC}"
else
  echo -e "${BAD}Builds are different${NC}"
  echo -e "${NOTE}$FIRST${NC}"
  echo -e "${NOTE}$SECOND${NC}"
  exit 1
fi
