#!/bin/bash
# Print changelog of the next release for pnpm changelog and release.sh.

set -euo pipefail
shopt -s nullglob
export LC_ALL=C

REPO=hplush/slowreader
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

step() {
  printf '\033[0;90m%s\033[0m\n' "$1" >&2
}
error() {
  printf '\033[31m%s\033[0m\n' "$1" >&2
  exit 1
}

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
if [ "$(git -C "$ROOT" branch --show-current)" = "release" ]; then
  step "Fix release can’t find fixed CVEs, add them to unreleased-changes/"
elif ! curl -fsSL -o "$WORK/previous.json" \
  "https://github.com/$REPO/releases/download/$PREVIOUS/sbom.cdx.json"; then
  step "$PREVIOUS has no SBOM, add fixed CVEs to unreleased-changes/"
else
  STAGING=$(curl -fsS https://dev.slowreader.app/manifest.json | jq -r .commit)
  if [ "$STAGING" != "$(git -C "$ROOT" rev-parse HEAD)" ]; then
    step "Staging runs ${STAGING:0:8}, fixed CVEs of newer commits are not here"
  fi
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
  step "Found $(wc -l < "$WORK/deps.md" | tr -d ' ') dependencies with fixed CVEs"
fi
echo >&2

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
  echo "## ${1:-Unreleased}"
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

if [ -n "${2:-}" ]; then
  cp "$WORK/changes.md" "$2"
fi
if [ -t 1 ]; then
  HEADER=$'\033[1;35m'
  ADDED=$'\033[32m'
  REMOVED=$'\033[31m'
  TEXT=$'\033[36m'
  URL=$'\033[90m'
  RESET=$'\033[0m'
  sed -E \
    -e "s/^#+ .*/$HEADER&$RESET/" \
    -e "s/^(_.* · )(\+[0-9]+) (−[0-9]+)_$/\1$ADDED\2$RESET $REMOVED\3${RESET}_/" \
    -e "s/\[([^]]+)\]\(([^)]+)\)/$TEXT[\1]$URL(\2)$RESET/g" \
    "$WORK/changes.md"
else
  cat "$WORK/changes.md"
fi
