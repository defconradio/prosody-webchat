#!/usr/bin/env bash
set -euo pipefail

CMD="${1:-help}"
shift || true

case "$CMD" in
  adduser)
    if [[ $# -ne 1 ]]; then
      echo "Usage: $0 adduser user@domain" >&2
      exit 1
    fi
    docker compose exec prosody prosodyctl adduser "$1"
    ;;
  deluser)
    if [[ $# -ne 1 ]]; then
      echo "Usage: $0 deluser user@domain" >&2
      exit 1
    fi
    docker compose exec prosody prosodyctl deluser "$1"
    ;;
  passwd)
    if [[ $# -ne 1 ]]; then
      echo "Usage: $0 passwd user@domain" >&2
      exit 1
    fi
    docker compose exec prosody prosodyctl passwd "$1"
    ;;
  sync-certs)
    # Copy Caddy's issued Let's Encrypt certificate into Prosody's cert volume for port 5222 native clients.
    DOMAIN="${1:-}"
    if [[ ! "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$ ]]; then
      echo "Usage: $0 sync-certs chat.example.com" >&2
      exit 1
    fi
    docker compose exec -T caddy cat "/data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/${DOMAIN}/${DOMAIN}.crt" \
      | docker compose exec -T prosody sh -c "cat > /etc/prosody/certs/${DOMAIN}.crt"
    docker compose exec -T caddy cat "/data/caddy/certificates/acme-v02.api.letsencrypt.org-directory/${DOMAIN}/${DOMAIN}.key" \
      | docker compose exec -T prosody sh -c "cat > /etc/prosody/certs/${DOMAIN}.key && chmod 600 /etc/prosody/certs/${DOMAIN}.key && chown prosody:prosody /etc/prosody/certs/${DOMAIN}.*"
    docker compose exec prosody prosodyctl shell module reload tls || true
    echo "Certificates synced for ${DOMAIN}."
    ;;
  sync-revocations)
    # Note: the top-level `shift` already consumed "sync-revocations", so the
    # remaining arguments (e.g. --dry-run) are passed straight through.
    docker compose exec -T auth-bridge node src/sync-revocations.mjs "$@"
    ;;
  status)
    docker compose ps
    ;;
  logs)
    docker compose logs -f --tail=100 "$@"
    ;;
  *)
    cat <<'USAGE'
Usage: ./scripts/xmpp-ctl.sh <command> [args]

Commands:
  adduser <user@domain>     Create a new XMPP user (prompts interactively for password)
  passwd <user@domain>      Change an existing user's password
  deluser <user@domain>     Remove an XMPP user
  sync-certs <domain>       Copy Caddy TLS cert/key to Prosody for port 5222 native clients
  sync-revocations [--dry-run]  Disable/delete disabled or deleted Firebase users in Prosody
  status                    Show running containers
  logs [service]            Follow container logs (caddy or prosody)
USAGE
    ;;
esac
