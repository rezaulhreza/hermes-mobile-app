#!/bin/sh
# Print one hash of everything that goes into the native app (packages, modules, app config).
# Needs the variables of the release in the environment.
set -eu
cd "$(dirname "$0")/.."
npx expo-updates fingerprint:generate --platform ios --workflow managed |
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const h=JSON.parse(s).hash;if(!h)process.exit(1);console.log(h)})'
