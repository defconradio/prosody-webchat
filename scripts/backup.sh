#!/usr/bin/env bash
set -euo pipefail

# Encrypted backup and restore for the persistent Prosody/Caddy volumes.
# 
# `prosody_data` is the only place on the host that holds user data: salted
# XMPP password hashes (accounts/), handle roles (account_roles/), MAM
# archives, XEP-0363 uploaded files and upload quota counters. Caddy's
# certificates are backed up too so a rebuild does not have to re-request
# them from Let's Encrypt (which is rate limited).
#
# Usage:
#   ./scripts/backup.sh backup              Create an encrypted archive
#   ./scripts/backup.sh list                List existing archives
#   ./scripts/backup.sh verify <file>       Decrypt and check an archive
#   ./scripts/backup.sh restore <file>      Restore prosody_data from an archive
#
# Environment overrides:
#   BACKUP_DIR                Where archives are written (default ./backups)
#   BACKUP_PASSPHRASE_FILE    Passphrase file (default ~/.config/prosody-webchat/backup.passphrase)
#   BACKUP_RETENTION          How many archives to keep locally (default 14)
#   COMPOSE_PROJECT_NAME      Compose project name (default: repo directory name)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

PROJECT="${COMPOSE_PROJECT_NAME:-$(basename "$REPO_ROOT")}"
BACKUP_DIR="${BACKUP_DIR:-$REPO_ROOT/backups}"
PASSPHRASE_FILE="${BACKUP_PASSPHRASE_FILE:-$HOME/.config/prosody-webchat/backup.passphrase}"
RETENTION="${BACKUP_RETENTION:-14}"

# Reuse the pinned image: it is already local and has tar, find and chown.
IMAGE="prosodyim/prosody:13.0"
BACKUP_LOCK_FILE="${BACKUP_LOCK_FILE:-/tmp/prosody-webchat-backup.lock}"

if [[ "${BACKUP_LOCK_HELD:-0}" != "1" ]]; then
  exec 9>"$BACKUP_LOCK_FILE"
  if ! flock -n 9; then
    echo "Error: another backup is already running" >&2
    exit 1
  fi
fi

PROSODY_VOL="${PROJECT}_prosody_data"
CADDY_VOL="${PROJECT}_caddy_data"

# `id prosody` inside the image.
PROSODY_UID=100
PROSODY_GID=102

GPG_ARGS=(
  --batch --yes --quiet --no-tty
  --pinentry-mode loopback
  --passphrase-file "$PASSPHRASE_FILE"
  --cipher-algo AES256
  --s2k-digest-algo SHA512
  --compress-algo none
)

err() { echo "Error: $*" >&2; exit 1; }

require_passphrase() {
  if [[ ! -f "$PASSPHRASE_FILE" ]]; then
    cat >&2 <<EOF
Error: passphrase file not found: $PASSPHRASE_FILE

Generate one (once), then store a copy somewhere safe and separate from the host:

  mkdir -p "\$(dirname "$PASSPHRASE_FILE")"
  openssl rand -base64 48 > "$PASSPHRASE_FILE"
  chmod 600 "$PASSPHRASE_FILE"

Losing this file means the backups cannot be decrypted. It is not recoverable.
EOF
    exit 1
  fi
  local mode
  mode="$(stat -c '%a' "$PASSPHRASE_FILE")"
  if [[ "$mode" != "600" && "$mode" != "400" ]]; then
    err "passphrase file $PASSPHRASE_FILE has mode $mode; expected 600 or 400 (run: chmod 600 $PASSPHRASE_FILE)"
  fi
}

require_volume() {
  docker volume inspect "$1" >/dev/null 2>&1 \
    || err "volume $1 not found. Is COMPOSE_PROJECT_NAME=\"$PROJECT\" correct for this checkout?"
}

# Build the set of bind mounts for the archive container. Host config is
# included because a bare volume restore is useless without .env and the
# Firebase service account key.
host_mounts() {
  HOST_MOUNTS=()
  [[ -f "$REPO_ROOT/.env" ]] && HOST_MOUNTS+=(-v "$REPO_ROOT/.env:/src/host/.env:ro")
  [[ -d "$REPO_ROOT/secrets" ]] && HOST_MOUNTS+=(-v "$REPO_ROOT/secrets:/src/host/secrets:ro")
  return 0
}

cmd_backup() {
  require_passphrase
  require_volume "$PROSODY_VOL"
  require_volume "$CADDY_VOL"

  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"

  local ts out tmp
  ts="$(date +%Y%m%dT%H%M%S)"
  out="$BACKUP_DIR/prosody-webchat-${ts}.tar.gz.gpg"
  tmp="${out}.part"

  # Never leave a truncated archive behind that looks valid.
  trap 'rm -f "$tmp"' EXIT

  host_mounts

  echo "Backing up ${PROSODY_VOL} and ${CADDY_VOL} -> ${out}"

  # tar runs in the image, gzip and gpg on the host. The Prosody unix socket
  # cannot be archived and is reported as "socket ignored"; that is expected
  # and does not affect the exit status.
  docker run --rm --entrypoint sh \
    -v "${PROSODY_VOL}:/src/prosody_data:ro" \
    -v "${CADDY_VOL}:/src/caddy_data:ro" \
    "${HOST_MOUNTS[@]+"${HOST_MOUNTS[@]}"}" \
    "$IMAGE" -c 'tar cf - -C /src .' \
    | gzip -6 \
    | gpg "${GPG_ARGS[@]}" -c -o "$tmp" -

  mv "$tmp" "$out"
  trap - EXIT

  if ! cmd_verify_quiet "$out"; then
    rm -f "$out"
    err "archive failed verification and was removed: $out"
  fi

  ( cd "$BACKUP_DIR" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256" )

  local size
  size="$(du -h "$out" | cut -f1)"
  echo "OK  ${out} (${size})"
  echo "    sha256: $(cut -d' ' -f1 < "$out.sha256")"

  prune "$out"
  echo
  echo "This archive is on the same host as the data. Copy it off the VPS:"
  echo "  scp $(basename "$out") user@elsewhere:/path/to/backups/"
}

cmd_verify_quiet() {
  gpg "${GPG_ARGS[@]}" -d "$1" 2>/dev/null | tar tzf - >/dev/null 2>&1
}

cmd_verify() {
  local file="${1:-}"
  [[ -n "$file" ]] || err "Usage: $0 verify <archive>"
  [[ -f "$file" ]] || err "archive not found: $file"
  require_passphrase

  echo "Verifying $file"
  if ! cmd_verify_quiet "$file"; then
    err "archive is corrupt or the passphrase is wrong: $file"
  fi

  if [[ -f "$file.sha256" ]]; then
    ( cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256" )
  fi

  local listing accounts uploads
  listing="$(gpg "${GPG_ARGS[@]}" -d "$file" 2>/dev/null | tar tzf -)"
  accounts="$(printf '%s\n' "$listing" | grep -c '/accounts/.*\.dat$' || true)"
  uploads="$(printf '%s\n' "$listing" | grep -c 'file_share' || true)"

  echo "Contents:"
  printf '  %-28s %s\n' "prosody accounts" "$accounts"
  printf '  %-28s %s\n' "shared file entries" "$uploads"
  for section in prosody_data caddy_data host; do
    if printf '%s\n' "$listing" | grep -q "^\./$section/"; then
      printf '  %-28s %s\n' "$section" "present"
    else
      printf '  %-28s %s\n' "$section" "MISSING"
    fi
  done
  echo "OK"
}

cmd_list() {
  if [[ ! -d "$BACKUP_DIR" ]]; then
    echo "No backup directory at $BACKUP_DIR"
    return 0
  fi
  local found=0 f
  for f in "$BACKUP_DIR"/*.tar.gz.gpg; do
    [[ -e "$f" ]] || continue
    found=1
    printf '%s  %8s  %s\n' \
      "$(date -r "$f" '+%Y-%m-%dT%H:%M:%S')" \
      "$(du -h "$f" | cut -f1)" \
      "$(basename "$f")"
  done
  (( found )) || echo "No archives in $BACKUP_DIR"
}

prune() {
  local protected="${1:-}"
  local -a files=()
  local f
  # Oldest first: the timestamp in the name sorts lexicographically.
  while IFS= read -r f; do files+=("$f"); done < <(
    find "$BACKUP_DIR" -maxdepth 1 -name 'prosody-webchat-*.tar.gz.gpg' -print | sort
  )

  local count="${#files[@]}"
  (( count > RETENTION )) || return 0

  local -a old=()
  for f in "${files[@]}"; do
    [[ "$f" == "$protected" ]] || old+=("$f")
  done

  local keep_old=$(( RETENTION - 1 ))
  (( keep_old < 0 )) && keep_old=0
  local remove=$(( ${#old[@]} - keep_old ))
  (( remove > 0 )) || return 0
  echo "Pruning ${remove} archive(s), keeping the newest ${RETENTION}:"
  local i
  for (( i = 0; i < remove; i++ )); do
    echo "  - $(basename "${old[$i]}")"
    rm -f "${old[$i]}" "${old[$i]}.sha256"
  done
}

cmd_restore() {
  local file="${1:-}"
  [[ -n "$file" ]] || err "Usage: $0 restore <archive>"
  [[ -f "$file" ]] || err "archive not found: $file"
  require_passphrase
  require_volume "$PROSODY_VOL"

  # Refuse to stop Prosody for an archive that cannot even be read.
  echo "Verifying $file before touching any data"
  cmd_verify_quiet "$file" \
    || err "archive is corrupt, truncated, or the passphrase is wrong: $file"

  # Deliberately not `local`: the EXIT trap below runs after this function has
  # returned, and under `set -u` a reference to a vanished local would fail.
  RESTORE_TMPDIR="$(mktemp -d)"
  trap 'rm -rf "${RESTORE_TMPDIR:-}"' EXIT
  local tmpdir="$RESTORE_TMPDIR"

  echo "Extracting $file"
  gpg "${GPG_ARGS[@]}" -d "$file" | tar xzf - -C "$tmpdir"
  [[ -d "$tmpdir/prosody_data" ]] \
    || err "archive does not contain prosody_data/ — refusing to restore"
  [[ -d "$tmpdir/prosody_data/xmpp%2elat" || -n "$(find "$tmpdir/prosody_data" -mindepth 1 -maxdepth 1 -print -quit)" ]] \
    || err "prosody_data/ in the archive is empty — refusing to restore"

  local accounts
  accounts="$(find "$tmpdir/prosody_data" -path '*/accounts/*.dat' | wc -l)"
  echo "Archive contains ${accounts} account file(s)."

  echo "Stopping prosody so the volume is not written to during restore"
  docker compose stop prosody

  # Wipe and repopulate in one helper container so ownership is correct for
  # the way Prosody runs inside the image (uid 100).
  docker run --rm --entrypoint sh \
    -v "${PROSODY_VOL}:/dst:rw" \
    -v "$tmpdir/prosody_data:/src:ro" \
    "$IMAGE" -c "set -e; find /dst -mindepth 1 -delete; cp -a /src/. /dst/; chown -R ${PROSODY_UID}:${PROSODY_GID} /dst"

  echo "Starting prosody"
  docker compose start prosody
  sleep 3

  docker compose exec -T prosody prosodyctl about >/dev/null \
    || err "prosody did not come back up cleanly; check: docker compose logs prosody"

  echo "Restore complete. Verify an account still authenticates before trusting it:"
  echo "  ./scripts/xmpp-ctl.sh status"
  echo "  docker compose exec -T prosody prosodyctl shell <<< 'user:list(\"<domain>\")'"
}

case "${1:-backup}" in
  backup)  shift || true; cmd_backup "$@" ;;
  verify)  shift || true; cmd_verify "$@" ;;
  list)    shift || true; cmd_list "$@" ;;
  restore) shift || true; cmd_restore "$@" ;;
  *)
    cat <<'USAGE'
Usage: ./scripts/backup.sh <command> [args]

Commands:
  backup            Create an encrypted archive of prosody_data, caddy_data and host config (default)
  list              List local archives, newest last
  verify <file>     Decrypt an archive and check its structure and checksum
  restore <file>    Restore prosody_data from an archive (stops prosody first)

See README.md, TODO.md, and the operator's private deployment runbook for the full backup and restore procedure.
USAGE
    exit 1
    ;;
esac
