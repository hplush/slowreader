#!/bin/bash
# Release new version: move unreleased-changes/ to CHANGELOG.md, tag,
# wait for the image, sign it by hardware key, and deploy it to our server.
#
# Run it outside Dev Container.
#
# Use `ONLY_DEPLOY=1 ./scripts/release.sh` to deploy the latest release again.

set -euo pipefail
shopt -s nullglob
export LC_ALL=C

REPO=hplush/slowreader
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"; printf "$RESET"' EXIT

GRAY='\033[0;90m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
RED='\033[31m'
RESET='\033[0m'

step() {
  printf "$RESET%s$GRAY\n" "$1"
}
success() {
  printf "$GREEN%s$GRAY\n" "$1"
}
notify() {
  if command -v notify-send > /dev/null; then
    notify-send --app-name="Slow Reader Deploy" "$1" 2> /dev/null || true
  fi
}
action() {
  printf "$YELLOW%s\n" "$@"
  printf "$GRAY"
}
error() {
  printf "$RED%s$RESET\n" "$1" >&2
  exit 1
}
ask() {
  printf "$YELLOW"
  read -r "${@:2}" -p "$1" ANSWER
  printf "$GRAY"
}
deploy() {
  step "Waiting for the verifier"
  PUBLISHED=""
  PIPELINE=""
  while CODE=$(curl -sS -o "$WORK/verified.json" -w '%{http_code}' \
    "https://hplush.gitlab.io/slowreader-verifier/releases/$VERSION.json"); \
    [ "$CODE" != 200 ]; do
    [ "$CODE" = 404 ] || step "Verifier result: HTTP $CODE"
    # GitHub API returns 404 for a few seconds after the release
    if [ -z "$PUBLISHED" ]; then
      PUBLISHED=$(curl -fsS "https://api.github.com/repos/$REPO/releases/tags/$VERSION" \
        2> /dev/null | jq -r '.published_at // empty' || true)
    fi
    # Release workflow triggers the pipeline a few seconds after the release
    if [ -z "$PIPELINE" ] && [ -n "$PUBLISHED" ]; then
      PIPELINE=$(curl -fsS "https://gitlab.com/api/v4/projects/hplush%2Fslowreader-verifier/pipelines?source=trigger&created_after=$PUBLISHED&per_page=1" \
        | jq -r '.[0].web_url // empty' || true)
      [ -z "$PIPELINE" ] || step "$PIPELINE"
    fi
    sleep 60
  done
  if [ "$(jq -r .status "$WORK/verified.json")" != "verified" ]; then
    error "Verifier: $(jq -r .reason "$WORK/verified.json")"
  fi
  if [ "$(jq -r .image "$WORK/verified.json")" != "$(cat "$WORK/image.txt")" ]; then
    error "Verifier checked $(jq -r .image "$WORK/verified.json")"
  fi
  success "Verifier rebuilt the same image"

  # Server checks verifier’s signature by itself and takes the image from it
  step "Deploying $VERSION"
  notify "Touch hardware key to deploy"
  "$ROOT/infra/scripts/ssh-access.sh" \
    "$ROOT/infra/scripts/deploy.sh" "$VERSION" || error "Deploy failed"

  DEPLOYED=$(curl -fsS https://slowreader.app/manifest.json | jq -r .commit)
  if [ "$DEPLOYED" != "$RELEASED" ]; then
    error "slowreader.app runs $DEPLOYED commit"
  fi
  success "Deployed $VERSION"
}

# Commands output is gray to separate it from script’s steps
printf "$GRAY"

# Malicious dependency in Dev Container could steal the deploy access.
if [ -f /.dockerenv ] || [ -f /run/.containerenv ]; then
  error "Run it outside of Dev Container"
fi

if [ -n "${ONLY_DEPLOY:-}" ]; then
  VERSION=$(curl -fsSI "https://github.com/$REPO/releases/latest" \
    | tr -d '\r' | sed -n 's|^location: .*/tag/||Ip')
  DOWNLOAD="https://github.com/$REPO/releases/download/$VERSION"
  curl -fsSL -o "$WORK/image.txt" "$DOWNLOAD/image.txt"
  curl -fsSL -o "$WORK/image.txt.sig" "$DOWNLOAD/image.txt.sig"
  ssh-keygen -Y verify -f "$ROOT/verifier/allowed_signers" -I release \
    -n slowreader-release -s "$WORK/image.txt.sig" < "$WORK/image.txt" \
    || error "Wrong signature of $VERSION image"
  RELEASED=$(curl -fsSL "$DOWNLOAD/manifest.json" | jq -r .commit)
  step "Deploying $VERSION"
  deploy
  exit
fi

# Fixes are cherry-picked to release branch to skip unreleased features
if [ "${1:-}" = "fix" ]; then
  BRANCH=release
else
  BRANCH=main
fi
if [ "$(git -C "$ROOT" branch --show-current)" != "$BRANCH" ]; then
  error "Switch to $BRANCH branch"
fi
if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
  error "Commit or stash changes first"
fi
git -C "$ROOT" pull --ff-only

# It is not a CVE database check: Node.js marks releases with security fixes,
# so a newer one in the same line means that our version has known issues
NODE=$(cat "$ROOT/.node-version")
NODE_FIX=$(curl -fsS https://nodejs.org/dist/index.json | jq -r --arg node "$NODE" '
  ($node | split(".") | map(tonumber)) as $current
  | [.[] | select(.security)
    | (.version | ltrimstr("v") | split(".") | map(tonumber)) as $version
    | select($version[0] == $current[0] and $version > $current)][0].version
  // empty')
if [ -n "$NODE_FIX" ]; then
  error "Node.js $NODE_FIX is a security release, update by pnpm update-tools"
fi
success "Node.js $NODE has no newer security release"

osv_ids() {
  local version
  for version in $2; do
    awk -F '\t' -v purl="$1@$version" '
      $1 == purl { n = split($2, ids, " "); for (i = 1; i <= n; i++) print ids[i] }
    ' "$WORK/osv.tsv"
  done | sort -u
}

osv_cves() {
  local id
  while read -r id; do
    curl -fsS "https://api.osv.dev/v1/vulns/$id" \
      | jq -r '((.aliases // []) + (.upstream // []) | map(select(startswith("CVE-"))) | .[0]) // .id'
  done | sort -u
}

# Node.js has no CVE database with versions, and OSV gets nginx CVEs too late
# for a weekly release, but their changelogs mark security fixes by CVE
# in every version
changelog_cves() {
  curl -fsS "$1" \
    | awk -v header="$2" -v old="$3" -v new="$4" '
      function number(version, parts) {
        split(version, parts, ".")
        return parts[1] * 1000000 + parts[2] * 1000 + parts[3]
      }
      $0 ~ header {
        match($0, /[0-9]+\.[0-9]+\.[0-9]+/)
        version = substr($0, RSTART, RLENGTH)
        inside = number(version) > number(old) && number(version) <= number(new)
      }
      inside' \
    | { grep -oE 'CVE-[0-9]{4}-[0-9]+' || true; } | sort -u
}

# Staging runs main, so the new SBOM is there. Release runs outside
# Dev Container, so it must not build the SBOM by running dependencies.
touch "$WORK/deps.md" "$WORK/deps.tsv"
PREVIOUS=$(git -C "$ROOT" describe --tags --abbrev=0)
# Generated files would hide the size of real changes
DIFF=$(git -C "$ROOT" diff --numstat "$PREVIOUS" HEAD -- . ':!pnpm-lock.yaml' \
  ':!CHANGELOG.md' ':!unreleased-changes/' \
  | awk '{ added += $1; removed += $2 } END { printf "+%d −%d", added, removed }')
if [ "$BRANCH" != "main" ]; then
  step "Fix release can’t find fixed CVEs, add them to unreleased-changes/"
elif ! curl -fsSL -o "$WORK/previous.json" \
  "https://github.com/$REPO/releases/download/$PREVIOUS/sbom.cdx.json"; then
  step "$PREVIOUS has no SBOM, add fixed CVEs to unreleased-changes/"
else
  step "Waiting for staging to deploy $(git -C "$ROOT" rev-parse --short HEAD)"
  until [ "$(curl -fsS https://dev.slowreader.app/manifest.json | jq -r .commit)" \
    = "$(git -C "$ROOT" rev-parse HEAD)" ]; do
    sleep 15
  done
  curl -fsS -o "$WORK/next.json" https://dev.slowreader.app/.well-known/sbom
  # Package, its removed versions, all new versions, and added versions
  jq -r --slurpfile next "$WORK/next.json" '
    def versions: reduce .components[] as $c ({};
      .[$c.purl | sub("@[^@]*$"; "")] += [$c.version]);
    ($next[0] | versions) as $new
    | versions | to_entries[]
    | select($new[.key] and ($new[.key] | sort) != (.value | sort))
    | [.key, (.value - $new[.key] | join(" ")), ($new[.key] | join(" ")),
      ($new[.key] - .value | join(", "))]
    | @tsv' "$WORK/previous.json" > "$WORK/updated.tsv"
  step "Checking $(wc -l < "$WORK/updated.tsv" | tr -d ' ') updated dependencies for fixed CVEs"
  awk -F '\t' '
    { n = split($2 " " $3, versions, " "); for (i = 1; i <= n; i++) print $1 "@" versions[i] }
  ' "$WORK/updated.tsv" | sort -u | split -l 1000 - "$WORK/purls-"
  # OSV allows 1000 queries in one batch
  for purls in "$WORK"/purls-*; do
    jq -Rn '{queries: [inputs | {package: {purl: .}}]}' "$purls" \
      | curl -fsS https://api.osv.dev/v1/querybatch -d @- \
      | jq -r '.results[] | [.vulns[]?.id] | join(" ")' | paste "$purls" -
  done > "$WORK/osv.tsv"
  while IFS=$'\t' read -r PACKAGE OLD NEW ADDED; do
    if [ "$PACKAGE" = "pkg:generic/node" ]; then
      # Older major versions get the same fixes in their own changelog
      [ "${OLD%%.*}" = "${NEW%%.*}" ] || continue
      NAME="Node.js"
      changelog_cves "https://raw.githubusercontent.com/nodejs/node/main/doc/changelogs/CHANGELOG_V${NEW%%.*}.md" \
        '^<a id="[0-9.]+"></a>$' "$OLD" "$NEW" > "$WORK/fixed.txt"
    else
      NAME="\`$(sed 's|^pkg:npm/||; s|^pkg:apk/wolfi/||; s|%40|@|; s|%2B|+|g' <<< "$PACKAGE")\`"
      osv_ids "$PACKAGE" "$OLD" > "$WORK/old.txt"
      osv_ids "$PACKAGE" "$NEW" > "$WORK/new.txt"
      {
        # Batch answer has no aliases, so CVE is loaded only for changed IDs
        comm -23 <(comm -23 "$WORK/old.txt" "$WORK/new.txt" | osv_cves) \
          <(comm -13 "$WORK/old.txt" "$WORK/new.txt" | osv_cves)
        if [ "$PACKAGE" = "pkg:apk/wolfi/nginx-mainline" ]; then
          changelog_cves https://nginx.org/en/CHANGES '^Changes with nginx ' \
            "${OLD%-r*}" "${NEW%-r*}"
        fi
      } | sort -u > "$WORK/fixed.txt"
    fi
    if [ -s "$WORK/fixed.txt" ]; then
      printf '%s\tto %s to fix %s.\n' "$NAME" "${ADDED:-$NEW}" \
        "$(paste -sd, - < "$WORK/fixed.txt" | sed 's/,/, /g')" >> "$WORK/deps.tsv"
    fi
  done < "$WORK/updated.tsv"
  # System library is split to a few packages with the same CVEs
  awk -F '\t' '
    !($2 in names) { fixes[++count] = $2 }
    { names[$2] = ($2 in names ? names[$2] ", " : "") $1 }
    END {
      for (i = 1; i <= count; i++) print "Updated " names[fixes[i]] " " fixes[i]
    }' "$WORK/deps.tsv" > "$WORK/deps.md"
  success "Found $(wc -l < "$WORK/deps.md" | tr -d ' ') dependencies with fixed CVEs"
fi

# MAJOR.DATE.PATCH
CURRENT=$(sed -n "s/^export const VERSION = '\(.*\)'$/\1/p" "$ROOT/api/index.ts")
IFS=. read -r MAJOR DATE PATCH <<< "$CURRENT"
if [ "${1:-}" = "fix" ]; then
  VERSION="$MAJOR.$DATE.$((PATCH + 1))"
elif [ -z "${1:-}" ]; then
  VERSION="$MAJOR.$(date -u +%Y%m%d).0"
else
  error "Usage: ./scripts/release.sh [fix]"
fi
if git -C "$ROOT" rev-parse -q --verify "refs/tags/$VERSION" > /dev/null; then
  error "$VERSION was already released, use ./scripts/release.sh fix"
fi

grep -v 'valid-before=' "$ROOT/verifier/allowed_signers" \
  | grep -oE '[^ ]+ AAAA[^ ]+' | tac \
  | while read -r key; do ssh-add -L | grep -F "$key" && break; done \
  | head -n 1 > "$WORK/key.pub" || true
if [ ! -s "$WORK/key.pub" ]; then
  error "Add hardware key from verifier/allowed_signers to ssh-agent (YubiKey PIV: ssh-add -s /usr/lib64/libykcs11.so.2)"
fi

FEATURES=("$ROOT"/unreleased-changes/feature-*.md)
IMPROVEMENTS=("$ROOT"/unreleased-changes/improvement-*.md)
SECURITY=("$ROOT"/unreleased-changes/security-*.md)
FIXES=("$ROOT"/unreleased-changes/fix-*.md)
if [ ${#FEATURES[@]} -eq 0 ] && [ ${#IMPROVEMENTS[@]} -eq 0 ] \
  && [ ${#SECURITY[@]} -eq 0 ] && [ ${#FIXES[@]} -eq 0 ] \
  && [ ! -s "$WORK/deps.md" ]; then
  error "Add changes to unreleased-changes/"
fi
{
  echo "## $VERSION"
  echo
  echo "_$(date -u +%Y-%m-%d) · ${DIFF}_"
  for file in "${FEATURES[@]}" "${IMPROVEMENTS[@]}"; do
    echo
    sed '1s/^# /### /' "$file"
  done
  if [ ${#SECURITY[@]} -gt 0 ] || [ -s "$WORK/deps.md" ]; then
    echo
    echo "### Security & Privacy"
    echo
    for file in "${SECURITY[@]}"; do
      echo "- $(cat "$file")"
    done
    sed 's/^/- /' "$WORK/deps.md"
  fi
  if [ ${#FIXES[@]} -gt 0 ]; then
    echo
    echo "### Fixes"
    echo
    for file in "${FIXES[@]}"; do
      echo "- $(cat "$file")"
    done
  fi
} > "$WORK/changes.md"
printf "$RESET\n"
cat "$WORK/changes.md"
echo
ask "Release $VERSION with these changes? [y/N] "
[ "$ANSWER" = "y" ] || exit 1

# The demo database must be in the format of the released code. Fixes keep
# the pinned demo, since the demo workflow builds main, which can be newer.
if [ "$BRANCH" = "main" ]; then
  DEMO=hplush/slowreader-demo
  DEMO_TOKEN=$(curl -fsS "https://ghcr.io/token?scope=repository:$DEMO:pull" \
    | jq -r .token)
  demo_digest() {
    curl -sI "https://ghcr.io/v2/$DEMO/manifests/latest" \
      -H "Authorization: Bearer $DEMO_TOKEN" \
      -H "Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json" \
      | tr -d '\r' | sed -n 's/^docker-content-digest: //Ip'
  }
  OLD_DEMO=$(demo_digest)
  [ -n "$OLD_DEMO" ] || error "Can’t load $DEMO image"
  action "Run Demo Database workflow on main branch:" \
    "https://github.com/$REPO/actions/workflows/demo-db.yml"
  step "Waiting for the demo image"
  NEW_DEMO=$OLD_DEMO
  until [ -n "$NEW_DEMO" ] && [ "$NEW_DEMO" != "$OLD_DEMO" ]; do
    sleep 15
    NEW_DEMO=$(demo_digest)
  done
  sed -i.bak "s|ghcr.io/$DEMO@sha256:[0-9a-f]*|ghcr.io/$DEMO@$NEW_DEMO|" \
    "$ROOT/Dockerfile"
  rm "$ROOT/Dockerfile.bak"
  git -C "$ROOT" add Dockerfile
  git -C "$ROOT" commit --no-verify -m "Update demo database"
  success "Demo database is updated"
fi

{
  echo "# Change Log"
  echo
  cat "$WORK/changes.md"
  tail -n +2 "$ROOT/CHANGELOG.md"
} > "$WORK/CHANGELOG.md"
mv "$WORK/CHANGELOG.md" "$ROOT/CHANGELOG.md"
git -C "$ROOT" rm -q "${FEATURES[@]}" "${IMPROVEMENTS[@]}" "${SECURITY[@]}" \
  "${FIXES[@]}"
sed -i.bak "s/^export const VERSION = '.*'$/export const VERSION = '$VERSION'/" \
  "$ROOT/api/index.ts"
rm "$ROOT/api/index.ts.bak"
git -C "$ROOT" add CHANGELOG.md api/index.ts
# Hooks need Dev Container tools, and we change only generated text
git -C "$ROOT" commit --no-verify -m "Release $VERSION version"
git -C "$ROOT" tag -a "$VERSION" -m "$VERSION"
RELEASED=$(git -C "$ROOT" rev-parse HEAD)
if [ "$BRANCH" = "main" ]; then
  git -C "$ROOT" push --atomic origin main main:release "$VERSION"
else
  git -C "$ROOT" push --atomic origin release "$VERSION"
  # Bring changelog, version, and removed unreleased-changes/ back to main
  git -C "$ROOT" switch -q main
  git -C "$ROOT" pull -q --ff-only
  git -C "$ROOT" merge -q --no-edit release
  git -C "$ROOT" push -q origin main
fi
step "https://github.com/$REPO/actions/workflows/release.yml?query=branch%3A$VERSION"

step "Waiting for the image"
TOKEN=$(curl -fsS "https://ghcr.io/token?scope=repository:$REPO:pull" | jq -r .token)
DIGEST=""
until [ -n "$DIGEST" ]; do
  sleep 15
  DIGEST=$(curl -sI "https://ghcr.io/v2/$REPO/manifests/$VERSION" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Accept: application/vnd.oci.image.index.v1+json" \
    | tr -d '\r' | sed -n 's/^docker-content-digest: //Ip')
done

success "Image is built"
echo "ghcr.io/$REPO@$DIGEST" > "$WORK/image.txt"
action "Touch hardware key to sign:" "$(cat "$WORK/image.txt")"
notify "Touch hardware key to sign"
ssh-keygen -Y sign -n slowreader-release -f "$WORK/key.pub" "$WORK/image.txt"
# GitHub cuts comment to 1024 characters, workflow adds key and other fields
SIGNATURE=$(sed '1d;$d' "$WORK/image.txt.sig" | base64 -d \
  | tail -c +$(($(cut -d' ' -f2 "$WORK/key.pub" | base64 -d | wc -c) + 55)) | base64 -w 0)
if [ ${#SIGNATURE} -gt 1024 ]; then
  error "Signature is longer than 1024 characters of GitHub comment"
fi
# Workflow run with approval button, or list of runs if GitHub API limits us
RUN=$(curl -fsS "https://api.github.com/repos/$REPO/actions/workflows/release.yml/runs?head_sha=$RELEASED" \
  | jq -r '.workflow_runs[0].html_url // empty' || true)
action "Approve release environment with this comment:" \
  "${RUN:-https://github.com/$REPO/actions/workflows/release.yml?query=branch%3A$VERSION}" \
  "" "$SIGNATURE" ""

step "Waiting for the release"
until curl -fsI "https://github.com/$REPO/releases/tag/$VERSION" > /dev/null; do
  sleep 15
done
success "Released https://github.com/$REPO/releases/tag/$VERSION"

deploy
