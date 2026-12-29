#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_APP="${1:-$HOME/Applications/Codex 样式启动器.app}"
OUT_DIR="$(dirname "$OUT_APP")"
STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/codex-style-launcher.XXXXXX")"
STAGE_APP="$STAGE_DIR/Codex 样式启动器.app"

cleanup() {
  rm -rf "$STAGE_DIR"
}
trap cleanup EXIT

osacompile -o "$STAGE_APP" "$SCRIPT_DIR/main.applescript"

cp "$SCRIPT_DIR/launcher.cjs" "$STAGE_APP/Contents/Resources/launcher.cjs"
cp "$SCRIPT_DIR/assets/CodexStyle.icns" "$STAGE_APP/Contents/Resources/CodexStyle.icns"

PLIST="$STAGE_APP/Contents/Info.plist"
set_plist() {
  local key="$1"
  local type="$2"
  local value="$3"
  /usr/libexec/PlistBuddy -c "Set :$key $value" "$PLIST" 2>/dev/null \
    || /usr/libexec/PlistBuddy -c "Add :$key $type $value" "$PLIST"
}

set_plist CFBundleIdentifier string "local.tyler.codex-style-launcher"
set_plist CFBundleName string "Codex 样式启动器"
set_plist CFBundleIconFile string "CodexStyle.icns"
set_plist CFBundleShortVersionString string "1.0.2"
set_plist CFBundleVersion string "3"
set_plist LSUIElement bool true
set_plist OSAAppletShowStartupScreen bool false

codesign --force --deep --sign - "$STAGE_APP" >/dev/null

mkdir -p "$OUT_DIR"
rm -rf "$OUT_APP"
mv "$STAGE_APP" "$OUT_APP"
touch "$OUT_APP"

echo "Built: $OUT_APP"
