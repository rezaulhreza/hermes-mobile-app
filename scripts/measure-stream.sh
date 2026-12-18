#!/bin/sh
# Measure a streamed reply and an older page at the top of a chat, in a Release build.
#
# A Release build has no driver. Build one that has it:
#   1. git apply scripts/measure-stream.patch   (loads the driver in Release; never commit this)
#   2. EXPO_PUBLIC_DRIVE_PORT=8094 xcodebuild -workspace ios/Hermes.xcworkspace -scheme Hermes \
#        -configuration Release -sdk iphonesimulator -derivedDataPath <dir> build
#   3. git apply -R scripts/measure-stream.patch
#
# Run, the same simulator for both builds, one after the other:
#   scripts/measure-stream.sh <device id> <path to .app> [runs, default 3]
#
# Prints per run, from h.streamTurn(): frames, frames over 17, 34 and 50 ms, the worst and
# p95 frame, and the JS heap before and after, for a short chat and a long chat (3 turns).
# Then the free memory of the Mac. Driver port: 8094 (DRIVE_PORT). No Metro is needed.
set -e
DEVICE="${1:?device id}"
APP="${2:?path to .app}"
RUNS="${3:-3}"
cd "$(dirname "$0")/.."
export DRIVE_PORT=8094
echo "== $APP  $(memory_pressure | tail -1)"
for run in $(seq 1 "$RUNS"); do
  xcrun simctl terminate "$DEVICE" com.example.hermesnative 2>/dev/null || true
  xcrun simctl install "$DEVICE" "$APP"
  xcrun simctl launch "$DEVICE" com.example.hermesnative >/dev/null
  sleep 8
  node scripts/drive.mjs 'h.sample()' 'h.wait(800)' 'h.toolChat()' 'h.wait(2500)' 'h.streamTurn()' | tail -1 | tr -d '\n '; echo "  short #$run"
  node scripts/drive.mjs 'h.router.dismissAll()' 'h.wait(800)' 'h.toolChat(false, 8, true)' 'h.wait(3000)' 'h.streamTurn("sample-tools", { repeat: 3 })' | tail -1 | tr -d '\n '; echo "  long #$run"
done
