#!/bin/bash
# @file: doctor.sh
# @desc: inspect dependencies without changing accounts
set -uo pipefail
mode=${1:-all}
case "$mode" in
  all|check|compose|preview|ios|mac|asc) ;;
  *) echo 'Usage: bash doctor.sh [all|check|compose|preview|ios|mac|asc]' >&2; exit 2 ;;
esac
failed=0
need() {
  if command -v "$1" >/dev/null 2>&1; then
    printf 'OK       %-18s %s\n' "$1" "$(command -v "$1")"
  else
    printf 'MISSING  %-18s %s\n' "$1" "$2"
    failed=1
  fi
}
require_macos() {
  if [[ $(uname -s) != Darwin ]]; then
    echo "MISSING  macOS is required for capture and Swift composition"
    failed=1
  fi
}
if [[ $mode == all || $mode == check || $mode == asc ]]; then
  need bun "Install Bun for validation and API commands"
  need ffprobe "Install FFmpeg including ffprobe"
fi
if [[ $mode == all || $mode == preview ]]; then
  if [[ $mode == preview ]]; then need ffprobe "Install FFmpeg including ffprobe"; fi
  need ffmpeg "Install FFmpeg with libx264 and AAC"
  if command -v ffmpeg >/dev/null; then
    encoders=$(ffmpeg -hide_banner -encoders 2>/dev/null)
    for codec in libx264 aac; do
      if ! grep -Eq "[[:space:]]$codec[[:space:]]" <<<"$encoders"; then
        echo "MISSING  FFmpeg encoder $codec"
        failed=1
      else echo "OK       FFmpeg encoder $codec"; fi
    done
  fi
fi
if [[ $mode == all || $mode == mac || $mode == ios || $mode == compose ]]; then
  require_macos
  need xcrun "Install Xcode or the command line tools"
  if ! xcrun --find swiftc >/dev/null 2>&1; then
    echo "MISSING  Select a toolchain with swiftc"
    failed=1
  else echo "OK       Swift compiler"; fi
fi
if [[ $mode == all || $mode == ios ]]; then
  if ! xcodebuild -version 2>/dev/null | grep '^Xcode '; then
    echo "MISSING  Select full Xcode for iOS capture"
    failed=1
  fi
  if ! xcrun simctl list runtimes available 2>/dev/null | grep -E '^[[:space:]]*iOS ' ; then
    echo "MISSING  An available iOS Simulator runtime"
    failed=1
  fi
fi
if [[ $mode == all || $mode == mac ]]; then
  need screencapture "Use macOS screen capture tools"
  if [[ $(uname -s) == Darwin ]]; then
    version=$(sw_vers -productVersion)
    if (( ${version%%.*} < 15 )); then echo "MISSING  Window recording requires macOS 15+"; failed=1; fi
    if ! xcrun swift -e 'import CoreGraphics; import Darwin; exit(CGPreflightScreenCaptureAccess() ? 0 : 1)' ; then
      echo "MISSING  Screen Recording permission for this terminal or agent"
      failed=1
    else echo "OK       Screen Recording preflight"; fi
  fi
fi
if [[ $mode == asc ]]; then
  if [[ -n ${APP_STORE_CONNECT_API_KEY_ID:-${APP_STORE_CONNECT_API_KEY:-}} &&
        -n ${APP_STORE_CONNECT_API_ISSUER_ID:-${APP_STORE_CONNECT_API_ISSUER:-}} &&
        -r ${APP_STORE_CONNECT_API_KEY_PATH:-${APP_STORE_CONNECT_API_P8_PATH:-}} ]]; then
    echo "OK       ASC environment and readable key path (no API call)"
  else
    echo "MISSING  Export ASC key ID, issuer ID and readable key path in this shell"
    failed=1
  fi
fi
if [[ $mode == all ]]; then
  echo "INFO     For account work, run doctor.sh asc with the credentials environment"
fi
exit "$failed"
