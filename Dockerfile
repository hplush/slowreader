# Single image for the app (web client with server) and proxy. ROLE environment
# variable chooses what to run, see server/entrypoint.ts.
#
# Every part is installed and built in its own stage with only its own
# dependencies, so a malicious web dependency can’t change the server code.

# Global to give the same image to SBOM
ARG HEALTHCHECK=ghcr.io/tarampampam/microcheck:1.4.0@sha256:c9f79cd408626de7c10f2d487d67339f49adf0ba61dde96ede65343269db1f85

# cgr.dev/chainguard/wolfi-base:latest
FROM --platform=$BUILDPLATFORM cgr.dev/chainguard/wolfi-base@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS tools

ENV NODE_VERSION=26.15.1 \
  NODE_CHECKSUM_X64=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae \
  NODE_CHECKSUM_ARM64=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420 \
  PNPM_VERSION=12.31.0 \
  PNPM_CHECKSUM_X64=d944b01e5fd762fef32b70e8ffcfbf52ff59d3c4d68f3c0b0122a4d24ca07c6a \
  PNPM_CHECKSUM_ARM64=5bc2b54b4840527a9490445953c73c15613042f90a17a046aa80d01ea7677327

# Docker downloads them and checks the hash, so we need no curl
ADD --checksum=sha256:${NODE_CHECKSUM_X64} \
  https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz \
  /download/node-amd64.tar.xz
ADD --checksum=sha256:${NODE_CHECKSUM_ARM64} \
  https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-arm64.tar.xz \
  /download/node-arm64.tar.xz
ADD --checksum=sha256:${PNPM_CHECKSUM_X64} \
  https://github.com/pnpm/pnpm/releases/download/v${PNPM_VERSION}/pnpm-linux-x64.tar.gz \
  /download/pnpm-amd64.tar.gz
ADD --checksum=sha256:${PNPM_CHECKSUM_ARM64} \
  https://github.com/pnpm/pnpm/releases/download/v${PNPM_VERSION}/pnpm-linux-arm64.tar.gz \
  /download/pnpm-arm64.tar.gz

# Node.js and pnpm for both architectures in /tools/amd64 and /tools/arm64
RUN <<EOF
  # Exit immediately if a command fails
  set -euo pipefail

  for ARCH in amd64 arm64; do
    if [ "$ARCH" = "amd64" ]; then
      NODE_ARCH="x64"
    else
      NODE_ARCH="arm64"
    fi
    mkdir -p "/tools/$ARCH/bin" "/tools/$ARCH/share/pnpm"
    tar -xf "/download/node-$ARCH.tar.xz" -C "/tools/$ARCH/bin" \
      --strip-components=2 "node-v${NODE_VERSION}-linux-${NODE_ARCH}/bin/node"
    tar -xz -f "/download/pnpm-$ARCH.tar.gz" -C "/tools/$ARCH/share/pnpm"
    ln -s /usr/local/share/pnpm/pnpm "/tools/$ARCH/bin/pnpm"
  done
  rm -r /download
EOF

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
# Vite fails if any project from root tsconfig.json references is missing
COPY api/tsconfig.json api/
COPY core/tsconfig.json core/
COPY extension/tsconfig.json extension/
COPY landings/tsconfig.json landings/
COPY loader-tests/tsconfig.json loader-tests/
COPY proxy/tsconfig.json proxy/
COPY scripts/tsconfig.json scripts/
COPY server/tsconfig.json server/
COPY test/tsconfig.json test/
COPY web/tsconfig.json web/

# Node.js for the image’s platform, for the server and the final image
# cgr.dev/chainguard/wolfi-base:latest
FROM cgr.dev/chainguard/wolfi-base@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS target
ARG TARGETARCH
# Exact versions to get the same libraries in every build
RUN apk add --no-cache libatomic=16.2.0-r5 libstdc++=16.2.0-r5
COPY --from=tools /tools/${TARGETARCH}/ /usr/local/
COPY --from=tools /app/ /app/
WORKDIR /app

# Web assets are the same on ARM, and Node.js crashes in ARM emulation
# cgr.dev/chainguard/wolfi-base:latest
FROM --platform=$BUILDPLATFORM cgr.dev/chainguard/wolfi-base@sha256:0832f44406b8c9adac5783a829e2cae1daa7a7f32f56e61135f13151995385fc AS native
ARG BUILDARCH
RUN apk add --no-cache libatomic=16.2.0-r5 libstdc++=16.2.0-r5
COPY --from=tools /tools/${BUILDARCH}/ /usr/local/
COPY --from=tools /app/ /app/
WORKDIR /app

# Demo database loads real feeds, so web/demo/Dockerfile builds it separately.
# Run `pnpm update-docker` to take the latest one.
# Only files are copied from the demo image, so its x64 platform is fine on ARM.
# ghcr.io/hplush/slowreader-demo:latest
FROM --platform=linux/amd64 ghcr.io/hplush/slowreader-demo@sha256:be8eedf1ae93d23e20fa2c9a791bd9e70917d303f0ae6b2ad56b29095cba7752 AS demo

FROM native AS client
COPY api/package.json api/
COPY core/package.json core/
COPY extension/package.json extension/
COPY landings/package.json landings/
COPY web/package.json web/
COPY proxy/package.json proxy/
COPY server/package.json server/
RUN pnpm install --frozen-lockfile --ignore-scripts --prod -F web... -F landings
COPY docs/ docs/
COPY CHANGELOG.md ./
COPY android/ android/
COPY api/ api/
COPY core/ core/
COPY extension/ extension/
COPY ios/ ios/
COPY landings/ landings/
COPY web/ web/
COPY --from=demo /screenshots/ landings/screenshots/
COPY --from=demo /demo.json /demo.sqlite web/public/
COPY --from=demo /og.jpg /og.jpg
# manifest.json takes the commit from it, since the image has no .git
ARG COMMIT
RUN --network=none OG_IMAGE=/og.jpg pnpm -F landings build && \
  pnpm -F web build:routes && \
  pnpm -F web build:web

FROM client AS storybook
# Storybook writes build time to project.json, which no one needs
RUN --network=none pnpm -F web build:visual && \
  rm web/storybook-static/project.json

FROM target AS server
COPY server/aaguids/ server/aaguids/
RUN node server/aaguids/download.ts
COPY api/package.json api/
COPY proxy/package.json proxy/
COPY server/package.json server/
ARG SOURCE_DATE_EPOCH
RUN pnpm install --frozen-lockfile --ignore-scripts --prod -F server... && \
  rm -r node_modules/.pnpm-store
RUN --network=none pnpm -F server... sbom --prod --sbom-format cyclonedx \
  --sbom-spec-version 1.6 > /server.cdx.json
COPY api/ api/
COPY proxy/ proxy/
COPY server/ server/

# cgr.dev/chainguard/nginx:latest
FROM cgr.dev/chainguard/nginx@sha256:97b5c79c72a8c954fae7fd2b02579cd6717d6a0e26550a7fa623cc0127c87d39 AS base

FROM ${HEALTHCHECK} AS healthcheck

FROM client AS sbom
ARG HEALTHCHECK
COPY --from=server /server.cdx.json /server.cdx.json
COPY --from=base /usr/lib/apk/db/installed /base-packages
COPY --from=target /usr/lib/apk/db/installed /target-packages
# Only these packages of target get into the final image
RUN --network=none node web/scripts/merge-sbom.ts /server.cdx.json \
  "$HEALTHCHECK" /base-packages /target-packages libatomic libstdc++

FROM base AS production

LABEL org.opencontainers.image.source=https://github.com/hplush/slowreader
LABEL org.opencontainers.image.description="Slow Reader"
LABEL org.opencontainers.image.licenses=AGPL-3.0-or-later
ARG COMMIT
LABEL org.opencontainers.image.revision=$COMMIT

ENV NODE_ENV=production \
  LOGUX_HOST=0.0.0.0 \
  LOGUX_LOGGER=json

COPY --from=target /usr/local/bin/node /usr/local/bin/node
COPY --from=target /usr/lib/libatomic.so.1 /usr/lib/libstdc++.so.6 /usr/lib/
COPY --from=healthcheck /bin/httpcheck /usr/bin/httpcheck

COPY --from=client /app/web/nginx.conf /app/web/routes.regexp /etc/nginx/
COPY --from=sbom /app/web/dist/ /var/www/
# Workspace packages are symlinks to the folders next to node_modules/,
# so Node.js can strip their types
COPY --from=server /app/node_modules/ /var/app/node_modules/
COPY --from=server /app/api/ /var/app/api/
COPY --from=server /app/proxy/ /var/app/proxy/
COPY --from=server /app/server/ /var/app/server/
# Base image runs as nginx user, so WORKDIR before COPY would give
# the server user rights to replace code folders
WORKDIR /var/app

USER 65532

# nginx image stops by SIGQUIT, but Node.js needs SIGTERM for graceful exit
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/local/bin/node", "/var/app/server/entrypoint.ts"]
CMD []

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD ["/usr/bin/httpcheck", "http://127.0.0.1:2553/health"]

# Staging and previews add Storybook on top of the same production layers
FROM production AS staging
COPY --from=storybook /app/web/storybook-static/ /var/www/ui/

# Default target for `docker build .`
FROM production
