#!/bin/sh
# Send the JavaScript and the assets of this checkout to the last build that
# scripts/release-ios.sh uploaded, over the air (EAS Update).
#
#   scripts/release-ota.sh check             say if an update may go out, send nothing
#   scripts/release-ota.sh send "message"    send it; a phone takes it on its second start
#
# It uses the environment file of release-ios.sh, with one more value:
#   HERMES_EAS_PROJECT_ID   your EAS project. Install and log in first:
#                           npm install -g eas-cli && eas login
#
# A change to native code cannot go over the air. The script compares the native side of this
# checkout with the native side of the last build, and stops when they differ.
set -eu
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8

MODE="${1:?check or send}"
ENV_FILE="${HERMES_RELEASE_ENV:-$HOME/.config/hermes-native/release.env}"
RECORD="$(dirname "$ENV_FILE")/last-release"
[ -f "$ENV_FILE" ] || { echo "No environment file at $ENV_FILE"; exit 2; }
set -a
. "$ENV_FILE"
set +a
[ -n "${HERMES_EAS_PROJECT_ID:-}" ] || { echo "HERMES_EAS_PROJECT_ID is not set in $ENV_FILE"; exit 2; }
[ -f "$RECORD" ] || { echo "No upload is recorded in $RECORD. Upload a build first: scripts/release-ios.sh upload"; exit 2; }

cd "$(dirname "$0")/.."
read -r VERSION BUILD NATIVE < "$RECORD"
# The update must name the build on the phone, not the next one.
export HERMES_APP_VERSION="$VERSION" HERMES_BUILD_NUMBER="$BUILD"

NOW=$(scripts/native-fingerprint.sh)
if [ "$NOW" != "$NATIVE" ]; then
  echo "The native side changed since build $BUILD. This needs a new build: scripts/release-ios.sh upload"
  exit 1
fi
echo "The native side is the same as in $VERSION ($BUILD)."
[ "$MODE" = "send" ] || { echo "Nothing sent (mode: $MODE)."; exit 0; }

[ -z "$(git status --porcelain)" ] || { echo "Commit first: an update must be a commit."; exit 1; }
eas update --platform ios --channel production --environment production --non-interactive \
  --message "${2:?a message}"
