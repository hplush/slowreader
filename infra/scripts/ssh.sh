#!/bin/bash
# Connect to the server as admin through ssh-access.sh. Without arguments
# it opens a shell, with arguments it runs them on the server.
#
# Usage: ./infra/scripts/ssh.sh [COMMAND…]
# Use SERVER=IP before DNS points to the server.

set -euo pipefail

INFRA="$(cd "$(dirname "$0")/.." && pwd)"
printf "\033[0;33mTouch hardware key to connect\033[0m\n" >&2
exec "$INFRA/scripts/ssh-access.sh" ssh -4 \
  -o "UserKnownHostsFile=$INFRA/known_hosts" -o StrictHostKeyChecking=yes \
  -o HostKeyAlias=slowreader.app -o HostKeyAlgorithms=rsa-sha2-512 \
  -o PreferredAuthentications=publickey \
  "ai@${SERVER:-slowreader.app}" "$@"
