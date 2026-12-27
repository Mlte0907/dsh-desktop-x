#!/usr/bin/env bash
# DeepSeek Harness macOS Intel (x64) 桌面端一键安装脚本（dsh-desktop-x）。
# 用法：
#   curl -fsSL https://raw.githubusercontent.com/Mlte0907/dsh-desktop-x/master/install-macos.sh | bash
# 可选指定 tag（如 dsh-v0.3.0-rc.3）：
#   curl -fsSL https://raw.githubusercontent.com/Mlte0907/dsh-desktop-x/master/install-macos.sh | bash -s -- dsh-v0.3.0-rc.3
set -euo pipefail

REPO="Mlte0907/dsh-desktop-x"
TAG="${1:-}"
APP_NAME="DeepSeek Harness.app"
TARGET_APP="/Applications/${APP_NAME}"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Error: install-macos.sh only supports macOS." >&2
  exit 1
fi

ARCH="$(uname -m)"
if [ "$ARCH" != "x86_64" ]; then
  echo "Warning: detected architecture '$ARCH' (expected 'x86_64' for Intel macOS build)." >&2
fi

if pgrep -x "DeepSeek Harness" >/dev/null 2>&1; then
  echo "Error: 'DeepSeek Harness' is currently running. Please quit it before installing/upgrading." >&2
  exit 1
fi

if [ -n "$TAG" ]; then
  API_URL="https://api.github.com/repos/${REPO}/releases/tags/${TAG}"
else
  API_URL="https://api.github.com/repos/${REPO}/releases/latest"
fi

echo "Fetching release metadata from ${API_URL}..."
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "$API_URL")"

PARSED="$(python3 -c '
import json, sys
data = json.load(sys.stdin)
dmg_url = ""
sha_url = ""
for asset in data.get("assets", []):
    name = asset.get("name", "")
    if name.endswith("-mac-x64-unsigned.dmg"):
        dmg_url = asset.get("browser_download_url", "")
    elif name.endswith("-mac-x64-unsigned.dmg.sha256"):
        sha_url = asset.get("browser_download_url", "")
print(data.get("tag_name", ""))
print(dmg_url)
print(sha_url)
' <<< "$RELEASE_JSON")"

RESOLVED_TAG="$(printf '%s\n' "$PARSED" | sed -n '1p')"
DMG_URL="$(printf '%s\n' "$PARSED" | sed -n '2p')"
SHA_URL="$(printf '%s\n' "$PARSED" | sed -n '3p')"

if [ -z "$DMG_URL" ]; then
  echo "Error: no *-mac-x64-unsigned.dmg found in release '${RESOLVED_TAG:-unknown}'." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/dsh-macos-install.XXXXXX")"
MNT_DIR="${TMP_DIR}/mnt"
DMG_FILE="${TMP_DIR}/$(basename "$DMG_URL")"
mkdir -p "$MNT_DIR"

cleanup() {
  hdiutil detach "$MNT_DIR" -force >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Downloading ${RESOLVED_TAG}: $(basename "$DMG_URL")..."
curl -fL --progress-bar -o "$DMG_FILE" "$DMG_URL"

# SHA-256 verification is mandatory: never install an unverified DMG.
if [ -z "$SHA_URL" ]; then
  echo "Error: release ${RESOLVED_TAG} has no .sha256 checksum asset; refusing unverified install." >&2
  exit 1
fi
echo "Verifying SHA-256..."
EXPECTED_SHA="$(curl -fsSL "$SHA_URL" | awk '{print $1}')"
ACTUAL_SHA="$(shasum -a 256 "$DMG_FILE" | awk '{print $1}')"
if [ -z "$EXPECTED_SHA" ] || [ "$EXPECTED_SHA" != "$ACTUAL_SHA" ]; then
  echo "Error: SHA-256 mismatch! expected=${EXPECTED_SHA} actual=${ACTUAL_SHA}" >&2
  exit 1
fi
echo "SHA-256 verified: ${ACTUAL_SHA}"

echo "Mounting DMG..."
hdiutil attach -nobrowse -readonly -mountpoint "$MNT_DIR" "$DMG_FILE" >/dev/null

if [ ! -d "${MNT_DIR}/${APP_NAME}" ]; then
  echo "Error: '${APP_NAME}' not found inside mounted DMG." >&2
  exit 1
fi

RUN_PREFIX=""
if [ ! -w "/Applications" ] || { [ -e "$TARGET_APP" ] && [ ! -w "$TARGET_APP" ]; }; then
  RUN_PREFIX="sudo"
  echo "Administrator privileges required to write ${TARGET_APP}."
fi

echo "Installing to ${TARGET_APP}..."
if [ -d "$TARGET_APP" ]; then
  $RUN_PREFIX rm -rf "$TARGET_APP"
fi
$RUN_PREFIX ditto "${MNT_DIR}/${APP_NAME}" "$TARGET_APP"
$RUN_PREFIX xattr -dr com.apple.quarantine "$TARGET_APP" 2>/dev/null || true

echo "OK: Installed ${APP_NAME} (${RESOLVED_TAG}) to ${TARGET_APP}."
echo "User data is preserved under ~/.dsh."
