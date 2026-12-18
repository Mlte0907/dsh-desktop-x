#!/bin/bash
#
# One-shot installer for an already downloaded and verified DSH Desktop DMG.
# It is launched detached by the Host plugin, asks the packaged Electron app to
# quit through the native quit helper, waits for the Host to exit, replaces the
# app bundle, clears quarantine, and relaunches. All failures are logged and
# leave either the original app or a backup in place for recovery.
#
# This script runs only on macOS. It never requests administrator privileges.

set -u -o pipefail

APP_PATH=""
APP_PID=""
HOST_PID=""
DMG_PATH=""
VERSION=""
EXPECTED_SHA256=""
RESULT_PATH=""
LOG_PATH=""
QUIT_TOOL=""
CACHE_DIR=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --app) APP_PATH="${2:-}"; shift 2 ;;
    --pid) APP_PID="${2:-}"; shift 2 ;;
    --host-pid) HOST_PID="${2:-}"; shift 2 ;;
    --dmg) DMG_PATH="${2:-}"; shift 2 ;;
    --version) VERSION="${2:-}"; shift 2 ;;
    --sha256) EXPECTED_SHA256="${2:-}"; shift 2 ;;
    --result) RESULT_PATH="${2:-}"; shift 2 ;;
    --log) LOG_PATH="${2:-}"; shift 2 ;;
    --quit-tool) QUIT_TOOL="${2:-}"; shift 2 ;;
    --cache-dir) CACHE_DIR="${2:-}"; shift 2 ;;
    *) printf 'dsh-desktop-x install helper: unknown argument: %s\n' "$1" >&2; exit 2 ;;
  esac
done

if [ -z "$LOG_PATH" ]; then
  printf 'dsh-desktop-x install helper: --log is required\n' >&2
  exit 2
fi
mkdir -p "$(dirname "$LOG_PATH")" 2>/dev/null || true
exec >>"$LOG_PATH" 2>&1

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

EXITED=0
OLD_MOVED=0
NEW_INSTALLED=0
MOUNTED=0
FINISHED=0
WORK_DIR=""
MOUNT_POINT=""
STAGE_PATH=""
BACKUP_PATH=""

result_write() {
  local phase="$1"
  local code="${2:-}"
  local message="${3:-}"
  if [ -z "$RESULT_PATH" ]; then
    return 0
  fi
  local tmp="${RESULT_PATH}.tmp.$$"
  {
    printf 'phase=%s\n' "$phase"
    printf 'version=%s\n' "$VERSION"
    printf 'updated_at=%s\n' "$(date +%s)"
    if [ -n "$code" ]; then
      printf 'code=%s\n' "$code"
    fi
    if [ -n "$message" ]; then
      printf 'message=%s\n' "$message"
    fi
  } >"$tmp" 2>/dev/null && mv -f "$tmp" "$RESULT_PATH" 2>/dev/null
  return 0
}

cleanup_mount() {
  if [ "$MOUNTED" = 1 ] && [ -n "$MOUNT_POINT" ]; then
    /usr/bin/hdiutil detach "$MOUNT_POINT" >/dev/null 2>&1 || true
    MOUNTED=0
  fi
}

cleanup_work() {
  cleanup_mount
  if [ -n "$WORK_DIR" ] && [ -d "$WORK_DIR" ]; then
    rm -rf "$WORK_DIR" >/dev/null 2>&1 || true
  fi
}

trap cleanup_work EXIT

wait_for_pid_exit() {
  local pid="$1"
  local timeout="$2"
  local start
  start=$SECONDS
  while kill -0 "$pid" 2>/dev/null; do
    if [ $((SECONDS - start)) -ge "$timeout" ]; then
      return 1
    fi
    sleep 0.5
  done
  return 0
}

open_clean() {
  # The helper is spawned from DSH's Host process and therefore inherits
  # Host-only variables such as ELECTRON_RUN_AS_NODE=1. LaunchServices would
  # pass that environment to the app, causing Electron to run as Node and exit
  # immediately. Launch the app with a clean user environment instead.
  local target="$1"
  local user="${USER:-$(/usr/bin/id -un)}"
  /usr/bin/env -i \
    HOME="$HOME" \
    USER="$user" \
    LOGNAME="${LOGNAME:-$user}" \
    PATH="/usr/bin:/bin:/usr/sbin:/sbin" \
    SHELL="${SHELL:-/bin/zsh}" \
    TMPDIR="${TMPDIR:-/tmp}" \
    /usr/bin/open "$target"
}

rollback_app() {
  # The app main process has already exited at this point. Never move the
  # backup into an existing destination: macOS mv would nest it inside the
  # new bundle and still report success.
  if [ "$OLD_MOVED" = 1 ] && [ ! -d "$BACKUP_PATH" ]; then
    log "rollback: the backup bundle is missing at $BACKUP_PATH"
    return 1
  fi
  if [ "$NEW_INSTALLED" = 1 ] && [ ! -d "$BACKUP_PATH" ]; then
    log "rollback: no backup is available for the newly installed app"
    return 1
  fi
  if [ "$NEW_INSTALLED" = 1 ] && [ -d "$BACKUP_PATH" ]; then
    if [ -e "$APP_PATH" ]; then
      if ! rm -rf "$APP_PATH"; then
        log "rollback: could not remove the newly installed app at $APP_PATH"
        return 1
      fi
    fi
    if [ -e "$APP_PATH" ]; then
      log "rollback: destination still exists after removing the new app"
      return 1
    fi
  fi
  if [ "$OLD_MOVED" = 1 ] && [ -d "$BACKUP_PATH" ]; then
    if [ -e "$APP_PATH" ]; then
      log "rollback: refusing to move the backup into an existing destination"
      return 1
    fi
    if mv "$BACKUP_PATH" "$APP_PATH"; then
      log "rollback: restored the previous app bundle"
      OLD_MOVED=0
      NEW_INSTALLED=0
    else
      log "rollback: FAILED to restore $BACKUP_PATH to $APP_PATH"
      return 1
    fi
  fi
  if [ ! -d "$APP_PATH" ]; then
    log "rollback: no app bundle exists at $APP_PATH after restore"
    return 1
  fi
  return 0
}

fatal() {
  local code="$1"
  local message="$2"
  log "ERROR [$code] $message"
  cleanup_mount
  if [ "$EXITED" = 1 ] && [ "$FINISHED" = 0 ]; then
    if rollback_app; then
      # Persist the error before reopening the old app: the relaunched Host
      # reads this file on startup to show why the update did not complete.
      result_write error "$code" "$message"
      if open_clean "$APP_PATH" >/dev/null 2>&1; then
        log "rollback: reopened the previous app bundle"
      else
        log "rollback: could not reopen the previous app bundle"
      fi
    else
      log "rollback: FAILED; backup path is $BACKUP_PATH"
      result_write error "rollback-failed" "$message (rollback failed; original error: $code)"
      /usr/bin/osascript -e 'display notification "Automatic recovery failed. Check ~/Library/Logs/dsh-desktop-x-update/install.log." with title "DSH update failed"' >/dev/null 2>&1 || true
    fi
  else
    result_write error "$code" "$message"
  fi
  FINISHED=1
  exit 1
}

log "helper starting for version ${VERSION:-?}; appPid=${APP_PID:-?}; hostPid=${HOST_PID:-?}"

if [ -z "$APP_PATH" ] || [ -z "$APP_PID" ] || [ -z "$DMG_PATH" ] || [ -z "$VERSION" ] || [ -z "$EXPECTED_SHA256" ] || [ -z "$RESULT_PATH" ] || [ -z "$QUIT_TOOL" ] || [ -z "$CACHE_DIR" ]; then
  fatal config-error "The installer helper is missing a required argument."
fi
if [ ! -d "$APP_PATH" ]; then
  fatal app-not-found "The installed app bundle was not found."
fi
if [ ! -f "$DMG_PATH" ]; then
  fatal no-dmg "The downloaded DMG was not found."
fi
if [ ! -x "$QUIT_TOOL" ]; then
  fatal config-error "The quit helper is missing or not executable."
fi
if ! [[ "$EXPECTED_SHA256" =~ ^[0-9a-f]{64}$ ]]; then
  fatal config-error "The expected SHA-256 is invalid."
fi
if ! [[ "$APP_PID" =~ ^[0-9]+$ ]] || [ "$APP_PID" -le 1 ]; then
  fatal config-error "The application PID is invalid."
fi
if [ -n "$HOST_PID" ] && ! [[ "$HOST_PID" =~ ^[0-9]+$ ]]; then
  fatal config-error "The Host PID is invalid."
fi

mkdir -p "$CACHE_DIR" || fatal config-error "The cache directory could not be created."
WORK_DIR="$(mktemp -d "${CACHE_DIR}/run.XXXXXX")" || fatal config-error "The work directory could not be created."
MOUNT_POINT="$WORK_DIR/mnt"
mkdir -p "$MOUNT_POINT" || fatal config-error "The mount point could not be created."

APP_DIR="$(dirname "$APP_PATH")"
if [ ! -w "$APP_DIR" ]; then
  fatal permission-denied "The application directory is not writable."
fi

OLD_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP_PATH/Contents/Info.plist" 2>/dev/null | tr -d '\r\n')"
if [ -z "$OLD_BUNDLE_ID" ]; then
  fatal app-not-found "The installed app bundle has no readable bundle identifier."
fi

result_write verifying
log "re-verifying the downloaded DMG"
ACTUAL_SHA256="$(/usr/bin/shasum -a 256 "$DMG_PATH" 2>/dev/null | awk '{print $1}')"
if [ "$ACTUAL_SHA256" != "$EXPECTED_SHA256" ]; then
  fatal hash-mismatch "The DMG SHA-256 does not match the release checksum."
fi

result_write preparing
log "requesting a graceful quit of DSH (pid $APP_PID)"
if ! "$QUIT_TOOL" "$APP_PID"; then
  fatal quit-failed "The running DSH app did not accept the quit request."
fi
result_write quitting
if ! wait_for_pid_exit "$APP_PID" 120; then
  fatal quit-timeout "DSH did not exit within 120 seconds; install was cancelled."
fi
EXITED=1
log "DSH main process exited"

if [ -n "$HOST_PID" ] && [ "$HOST_PID" -gt 1 ]; then
  if ! wait_for_pid_exit "$HOST_PID" 30; then
    fatal host-still-running "DSH Host did not exit after the app closed; install was cancelled."
  fi
fi

result_write installing
log "mounting the downloaded DMG"
if ! /usr/bin/hdiutil attach -nobrowse -readonly -mountpoint "$MOUNT_POINT" "$DMG_PATH" >>"$LOG_PATH" 2>&1; then
  fatal mount-failed "The downloaded DMG could not be mounted."
fi
MOUNTED=1

NEW_APP="$MOUNT_POINT/DeepSeek Harness.app"
if [ ! -d "$NEW_APP" ]; then
  NEW_APP="$(find "$MOUNT_POINT" -maxdepth 1 -name '*.app' -type d -print -quit 2>/dev/null)"
fi
if [ -z "$NEW_APP" ] || [ ! -d "$NEW_APP" ]; then
  fatal app-not-found "The DMG does not contain an application bundle."
fi

NEW_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$NEW_APP/Contents/Info.plist" 2>/dev/null | tr -d '\r\n')"
if [ "$NEW_VERSION" != "$VERSION" ]; then
  fatal version-mismatch "The DMG version does not match the expected version."
fi

NEW_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$NEW_APP/Contents/Info.plist" 2>/dev/null | tr -d '\r\n')"
if [ "$NEW_BUNDLE_ID" != "$OLD_BUNDLE_ID" ]; then
  fatal identifier-mismatch "The DMG bundle identifier does not match the installed app."
fi

ARCHS="$(/usr/bin/lipo -archs "$NEW_APP/Contents/MacOS/DeepSeek Harness" 2>/dev/null)"
case " $ARCHS " in
  *" x86_64 "*) ;;
  *) fatal architecture-mismatch "The DMG is not an Intel x86_64 app." ;;
esac

STAGE_PATH="$APP_DIR/.dsh-update-staging-$$.app"
BACKUP_PATH="$APP_DIR/.dsh-update-backup-$$.app"
if [ -e "$STAGE_PATH" ] || [ -e "$BACKUP_PATH" ]; then
  fatal config-error "A temporary staging path already exists."
fi

log "copying the new app to the staging bundle"
if ! /usr/bin/ditto "$NEW_APP" "$STAGE_PATH" >>"$LOG_PATH" 2>&1; then
  fatal copy-failed "The new app could not be copied to /Applications."
fi

if /usr/bin/hdiutil detach "$MOUNT_POINT" >>"$LOG_PATH" 2>&1; then
  MOUNTED=0
else
  log "warning: could not detach the DMG before replacement; continuing"
fi

/usr/bin/xattr -dr com.apple.quarantine "$STAGE_PATH" >/dev/null 2>&1 || true

log "moving the previous app to a backup path"
if ! mv "$APP_PATH" "$BACKUP_PATH"; then
  fatal backup-failed "The previous app could not be moved to a backup path."
fi
OLD_MOVED=1

if ! mv "$STAGE_PATH" "$APP_PATH"; then
  fatal install-failed "The staged app could not be moved into place."
fi
NEW_INSTALLED=1
/usr/bin/xattr -dr com.apple.quarantine "$APP_PATH" >/dev/null 2>&1 || true

log "launching the updated app"
if ! open_clean "$APP_PATH" >>"$LOG_PATH" 2>&1; then
  fatal launch-failed "The updated app could not be opened."
fi

launched=0
i=0
while [ "$i" -lt 30 ]; do
  if /usr/bin/pgrep -f "$APP_PATH/Contents/MacOS/DeepSeek Harness" >/dev/null 2>&1; then
    launched=1
    break
  fi
  i=$((i + 1))
  sleep 1
done
if [ "$launched" = 1 ]; then
  sleep 3
  if ! /usr/bin/pgrep -f "$APP_PATH/Contents/MacOS/DeepSeek Harness" >/dev/null 2>&1; then
    launched=0
  fi
fi
if [ "$launched" != 1 ]; then
  fatal launch-failed "The updated app did not stay running after launch."
fi

if [ -d "$BACKUP_PATH" ]; then
  rm -rf "$BACKUP_PATH" >/dev/null 2>&1 || log "warning: could not remove the old app backup"
fi

result_write done
FINISHED=1
log "success: version $VERSION is running"
exit 0
