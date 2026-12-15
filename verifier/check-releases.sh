#!/bin/bash
# Rebuild every new GitHub Release and check that we get the same image

# Stop on any unexpected error, the next release, publish, or manual run will try again
set -euo pipefail

REPO=hplush/slowreader
IMAGE=ghcr.io/hplush/slowreader
# Last commit with verifier code, so anyone can read the code behind the result
VERIFIER=$(git -C "$(dirname "$0")" log -1 --format=%H -- check-releases.sh check-site.sh allowed_signers .gitlab-ci.yml)
mkdir -p releases
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Add release data to the result from stdin and put its signature to the append-only log
save() {
  # Signer and build only after their checks passed, so the page knows the failed step
  jq --arg tag "$TAG" --arg image "$IMAGE@$DIGEST" --arg commit "$COMMIT" --arg verifier "$VERIFIER" \
    --arg signer "$SIGNER" --arg build "$BUILD" \
    '{tag: $tag, image: $image, commit: $commit, verifier: $verifier}
      + ({signer: $signer, build: $build} | with_entries(select(.value != ""))) + .' \
    > "releases/$TAG.json"
  # Public Rekor log keeps signatures forever, so nobody can change the result
  cosign sign-blob --yes --key "$COSIGN_KEY" \
    --bundle "releases/$TAG.sigstore.json" "releases/$TAG.json" > /dev/null
  rm -f "releases/$TAG.tries"
}

broken() {
  jq -n --arg reason "$1" '{status: "broken", reason: $reason}' | save
}

for TAG in $(gh release list --repo "$REPO" --json tagName --jq '.[].tagName'); do
  [ -f "releases/$TAG.json" ] && continue
  # Release with only notes, like after failed image build, has nothing to deploy and check
  ASSETS=$(gh release view "$TAG" --repo "$REPO" --json assets --jq '.assets[].name')
  grep -qx image.txt <<< "$ASSETS" || continue
  # Values stay unknown in the result if a check fails before them
  DIGEST=unknown
  COMMIT=unknown
  SIGNER=""
  BUILD=""
  # Count attempts, because regular errors stop the script before saving
  echo >> "releases/$TAG.tries"
  # 3 failed runs mean the release itself is the problem, not the network
  if [ "$(wc -l < "releases/$TAG.tries")" -gt 3 ]; then
    broken "verification fails 3 times"
    continue
  fi

  # Image name with digest and its signature from the release
  gh release download "$TAG" --repo "$REPO" --pattern 'image.txt*' --dir "$WORK" --clobber
  DIGEST=$(cut -d@ -f2 "$WORK/image.txt")
  # GitHub signature proves that our release workflow built it from this tag
  TZ=UTC gh attestation verify "oci://$IMAGE@$DIGEST" --repo "$REPO" \
    --source-ref "refs/tags/$TAG" \
    --signer-workflow "$REPO/.github/workflows/release.yml" \
    --format json > "$WORK/attestation.json"
  # Retired keys in allowed_signers are valid only for images built before valid-before
  BUILT=$(jq -r '[.[0].verificationResult.verifiedTimestamps[]?.timestamp] | min // empty
    | .[0:19] | gsub("[-T:]"; "") + "Z"' "$WORK/attestation.json")
  if [ -z "$BUILT" ]; then
    broken "no build time in GitHub attestation"
    continue
  fi
  # Maintainer’s hardware key signature proves that a human approved the image
  if ! ssh-keygen -Y verify -f "$(dirname "$0")/allowed_signers" -I release -n slowreader-release \
    -Overify-time="$BUILT" -s "$WORK/image.txt.sig" < "$WORK/image.txt" > /dev/null 2>&1; then
    broken "no maintainer signature"
    continue
  fi
  # Maintainer’s name, which allowed_signers has next to the release role
  SIGNER=$(ssh-keygen -Y find-principals -f "$(dirname "$0")/allowed_signers" -n slowreader-release \
    -Overify-time="$BUILT" -s "$WORK/image.txt.sig" | grep -vx release)
  # Commit, which GitHub checked out for the workflow
  COMMIT=$(jq -r '.[0].verificationResult.signature.certificate.sourceRepositoryDigest' "$WORK/attestation.json")
  # Commit, which BuildKit wrote to provenance and replay will build
  # Multi-platform releases have provenance per platform, we rebuild only amd64
  SOURCE=$(docker buildx imagetools inspect "$IMAGE@$DIGEST" --format '{{json .Provenance}}' \
    | jq -r '(."linux/amd64" // .).SLSA.buildDefinition.externalParameters.configSource.digest.sha1')
  # Provenance must not point to another source code
  if [ "$SOURCE" != "$COMMIT" ]; then
    broken "provenance has $SOURCE commit"
    continue
  fi
  # GitHub Actions run, which built the image
  BUILD=$(jq -r '.[0].verificationResult.signature.certificate.runInvocationURI' "$WORK/attestation.json")

  # Image index has image and provenance, we need only the image
  PLATFORM=$(docker buildx imagetools inspect --raw "$IMAGE@$DIGEST" \
    | jq -r '.manifests[] | select(.platform.architecture == "amd64") | .digest')
  # Config digest covers all files and settings of the image
  CONFIG=$(docker buildx imagetools inspect --raw "$IMAGE@$PLATFORM" | jq -r .config.digest)
  # Rebuild the image from the same commit, base images, and build arguments
  docker buildx replay build "$IMAGE@$DIGEST" --platform linux/amd64 --progress quiet \
    --output "type=oci,dest=$WORK/replay.tar,rewrite-timestamp=true"
  # Clean the previous release’s rebuild
  rm -rf "$WORK/replay" && mkdir "$WORK/replay"
  tar -xf "$WORK/replay.tar" -C "$WORK/replay"
  REBUILT=$(jq -r '.manifests[0].digest' "$WORK/replay/index.json")
  # Same config digest means the rebuilt image has the same files and settings
  if [ "$(jq -r .config.digest "$WORK/replay/blobs/sha256/${REBUILT#sha256:}")" != "$CONFIG" ]; then
    broken "rebuild gives a different image"
    continue
  fi

  # Create container without running it to take files from the image
  CONTAINER=$(docker create "$IMAGE@$DIGEST")
  # Hashes of web client files for check-site.sh
  docker cp "$CONTAINER:/var/www/manifest.json" "$WORK/manifest.json"
  docker rm "$CONTAINER" > /dev/null
  jq '{status: "verified", manifest: .}' "$WORK/manifest.json" | save
done
