# Creates development machine inside docker
# so every developer will have the same environment

# registry.fedoraproject.org/fedora:45
FROM registry.fedoraproject.org/fedora@sha256:eb6cfbd441875644bd3f8df8e43347a667753268b42e856441b271c4c2748e43

ARG TARGETARCH

ENV NODE_VERSION=26.15.1 \
  NODE_CHECKSUM_X64=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae \
  NODE_CHECKSUM_ARM64=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420

ENV PNPM_VERSION=12.30.1 \
  PNPM_CHECKSUM_X64=49bb526fbc273538be733746d044ac016f20b12c74bf57dd35f5296c433ca2c2 \
  PNPM_CHECKSUM_ARM64=678a1e17b3c7e2c47222b6b0c64e461bac9aa5a392c093fe86842591a9c48322

ENV GRADLE_VERSION=9.9.4 \
  GRADLE_CHECKSUM=b2e9488498a2495d12f499d55c9a16fc48b1961ef051d384e13276e333de9f9b

ENV ANDROID_HOME=/usr/local/share/android \
  ANDROID_PLATFORM_VERSION=37.2_r02 \
  ANDROID_PLATFORM_CHECKSUM=17af98ec1427a1fed9ea278184aba71e53b87eca103655602f9fc64ef11ea4d3 \
  ANDROID_BUILD_TOOLS_VERSION=37.0.0 \
  ANDROID_BUILD_TOOLS_CHECKSUM=01af179347cbcd9c208b7f8171f7b21f6dd1d2f85bcd15e88caa51d5d7b86060

RUN dnf install -yq zsh micro git tig psmisc procps-ng gawk libatomic wget zip \
  gtk3 nss nspr alsa-lib cups-libs mesa-libgbm dbus-libs libX11-xcb \
  libXcomposite libXdamage libXrandr libXcursor libXi libxkbcommon \
  google-noto-sans-fonts google-noto-emoji-fonts gh jq bind-utils openssl \
  ansible-core openssh-clients iproute iputils which file lsof strace \
  nmap-ncat ripgrep unzip java-25-openjdk-devel android-tools \
  && dnf clean all \
  && rm -rf /var/cache/dnf

RUN <<EOF
  # Exit immediately if a command fails
  set -euo pipefail

  if [ "$TARGETARCH" = "amd64" ]; then
    export NODE_CHECKSUM=$NODE_CHECKSUM_X64
    export PNPM_CHECKSUM=$PNPM_CHECKSUM_X64
    export ARCH="x64"
  elif [ "$TARGETARCH" = "arm64" ]; then
    export NODE_CHECKSUM=$NODE_CHECKSUM_ARM64
    export PNPM_CHECKSUM=$PNPM_CHECKSUM_ARM64
    export ARCH="arm64"
  else
    echo "Unsupported architecture: $TARGETARCH"
    exit 1
  fi

  curl "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${ARCH}.tar.xz" \
    --fail --show-error --location --silent --output /node.tar.xz
  echo "$NODE_CHECKSUM /node.tar.xz" | sha256sum -c
  tar -xf /node.tar.xz -C /usr/local --remove-files --strip-components=1 \
    --exclude='*.md' --exclude='LICENSE' \
    --exclude='share' --exclude='lib/node_modules/' --exclude='bin/corepack'
  rm /node.tar.xz

  curl "https://github.com/pnpm/pnpm/releases/download/v${PNPM_VERSION}/pnpm-linux-${ARCH}.tar.gz" \
    --fail --show-error --location --silent --output /pnpm.tar.gz
  echo "$PNPM_CHECKSUM /pnpm.tar.gz" | sha256sum -c
  mkdir /usr/local/share/pnpm
  tar -xz -f /pnpm.tar.gz -C /usr/local/share/pnpm
  ln -s /usr/local/share/pnpm/pnpm /usr/local/bin/pnpm
  rm /pnpm.tar.gz
EOF

RUN <<EOF
  set -euo pipefail

  curl "https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip" \
    --fail --show-error --location --silent --output /gradle.zip
  echo "$GRADLE_CHECKSUM /gradle.zip" | sha256sum -c
  unzip -q /gradle.zip -d /usr/local/share
  ln -s "/usr/local/share/gradle-${GRADLE_VERSION}/bin/gradle" /usr/local/bin/gradle
  rm /gradle.zip

  mkdir -p "$ANDROID_HOME/platforms" "$ANDROID_HOME/build-tools"

  curl "https://dl.google.com/android/repository/platform-${ANDROID_PLATFORM_VERSION}.zip" \
    --fail --show-error --location --silent --output /platform.zip
  echo "$ANDROID_PLATFORM_CHECKSUM /platform.zip" | sha256sum -c
  unzip -q /platform.zip -d "$ANDROID_HOME/platforms"
  rm /platform.zip

  API_LEVEL="${ANDROID_PLATFORM_VERSION%_*}"
  # Gradle does not see the platform without this file, only SDK Manager creates it
  cat > "$ANDROID_HOME/platforms/android-${API_LEVEL}/package.xml" <<XML
  <common:repository
    xmlns:common="http://schemas.android.com/repository/android/common/02"
    xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
    <localPackage path="platforms;android-${API_LEVEL}">
      <type-details xsi:type="sdk:platformDetailsType">
        <api-level>${API_LEVEL}</api-level>
        <layoutlib api="15" />
      </type-details>
      <revision><major>${ANDROID_PLATFORM_VERSION#*_r}</major></revision>
      <display-name>Android SDK Platform ${API_LEVEL}</display-name>
    </localPackage>
  </common:repository>
XML

  # Archive of 37.0.0 is named r37, but 36.1.0 is r36.1
  ARCHIVE="${ANDROID_BUILD_TOOLS_VERSION%.0}"
  curl "https://dl.google.com/android/repository/build-tools_r${ARCHIVE%.0}_linux.zip" \
    --fail --show-error --location --silent --output /build-tools.zip
  echo "$ANDROID_BUILD_TOOLS_CHECKSUM /build-tools.zip" | sha256sum -c
  unzip -q /build-tools.zip -d /tmp/build-tools
  mv /tmp/build-tools/* "$ANDROID_HOME/build-tools/${ANDROID_BUILD_TOOLS_VERSION}"
  rm -r /build-tools.zip /tmp/build-tools
EOF

RUN useradd -s /bin/zsh developer

RUN mkdir /workspaces && chown developer:developer /workspaces

USER developer
RUN echo 'PS1="%d$ "' > ~/.zshrc
RUN mkdir /home/developer/.config && mkdir -p /home/developer/.local/share
RUN mkdir ~/.android && \
  ln -s /workspaces/slowreader/android/keys/adbkey ~/.android/adbkey
