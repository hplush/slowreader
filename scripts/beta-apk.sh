#!/bin/bash
# Build beta APK of the last commit in a clean container and sign it.
#
# Run it outside Dev Container: ./scripts/beta-apk.sh ~/slowreader-beta.p12

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RESULT="$ROOT/android/build/slowreader-beta.apk"
IMAGE=slowreader-android

error() {
  printf '\033[31m%s\033[0m\n' "$1" >&2
  exit 1
}

# Malicious dependency in Dev Container could steal the key
if [ -f /.dockerenv ] || [ -f /run/.containerenv ]; then
  error "Run it outside of Dev Container"
fi
[ -f "${1:-}" ] || error "Usage: ./scripts/beta-apk.sh PATH_TO_KEY"

DOCKER=$(command -v docker || command -v podman) || error "Install Docker"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

read -r -s -p "Key password: " PASSWORD
export PASSWORD
echo

"$DOCKER" build --tag "$IMAGE" "$ROOT/.devcontainer"

git -C "$ROOT" archive HEAD android web/public/icon-512.png \
  | "$DOCKER" run --rm -i "$IMAGE" bash -euc '
    cd "$(mktemp -d)"
    tar -x
    gradle assembleBeta --project-dir android --no-daemon --quiet >&2
    cat android/build/outputs/apk/beta/slowreader-beta-unsigned.apk
  ' > "$WORK/unsigned.apk"

cp "$1" "$WORK/key.p12"
tar -c -C "$WORK" unsigned.apk key.p12 \
  | "$DOCKER" run --rm -i --network none --env PASSWORD "$IMAGE" bash -euc '
    cd "$(mktemp -d)"
    tar -x
    "$ANDROID_HOME"/build-tools/*/apksigner sign --ks key.p12 \
      --ks-pass env:PASSWORD --out signed.apk unsigned.apk >&2
    cat signed.apk
  ' > "$WORK/signed.apk"

mkdir -p "$(dirname "$RESULT")"
mv "$WORK/signed.apk" "$RESULT"
echo "Signed APK: $RESULT"
