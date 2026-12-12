#!/bin/sh
set -eu

require_match() {
  name="$1"
  value="$2"
  pattern="$3"
  if ! printf '%s' "$value" | grep -Eq "$pattern"; then
    echo "Error: invalid value for ${name}" >&2
    exit 1
  fi
}

XMPP_DOMAIN="${XMPP_DOMAIN:-}"
MUC_DOMAIN="${MUC_DOMAIN:-}"
UPLOAD_DOMAIN="${UPLOAD_DOMAIN:-upload.${XMPP_DOMAIN}}"
PUBLIC_BASE_URL="${PUBLIC_BASE_URL:-https://${XMPP_DOMAIN}}"
ADMIN_JID="${ADMIN_JID:-}"
WEB_ORIGIN="${WEB_ORIGIN:-}"
ALLOW_S2S="${ALLOW_S2S:-false}"

# Strip a single trailing slash if provided.
PUBLIC_BASE_URL="${PUBLIC_BASE_URL%/}"

HOST_RE='^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'
JID_RE='^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'
ORIGIN_RE='^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$'

require_match "XMPP_DOMAIN" "$XMPP_DOMAIN" "$HOST_RE"
require_match "MUC_DOMAIN" "$MUC_DOMAIN" "$HOST_RE"
require_match "UPLOAD_DOMAIN" "$UPLOAD_DOMAIN" "$HOST_RE"
require_match "PUBLIC_BASE_URL" "$PUBLIC_BASE_URL" "$ORIGIN_RE"
require_match "ADMIN_JID" "$ADMIN_JID" "$JID_RE"

if [ -z "$WEB_ORIGIN" ]; then
  echo "Error: WEB_ORIGIN is required" >&2
  exit 1
fi

WEB_ORIGINS_LUA=""
OLD_IFS="$IFS"
IFS=','
for raw_origin in $WEB_ORIGIN; do
  origin="$(printf '%s' "$raw_origin" | tr -d '[:space:]')"
  [ -z "$origin" ] && continue
  require_match "WEB_ORIGIN entry" "$origin" "$ORIGIN_RE"
  if [ -n "$WEB_ORIGINS_LUA" ]; then
    WEB_ORIGINS_LUA="${WEB_ORIGINS_LUA}, \"${origin}\""
  else
    WEB_ORIGINS_LUA="\"${origin}\""
  fi
done
IFS="$OLD_IFS"

if [ -z "$WEB_ORIGINS_LUA" ]; then
  echo "Error: WEB_ORIGIN must include at least one valid origin" >&2
  exit 1
fi

if [ "$ALLOW_S2S" = "true" ]; then
  S2S_MODULE='    "s2s";'
  S2S_DISABLED=""
else
  S2S_MODULE=""
  S2S_DISABLED='    "s2s";'
fi

mkdir -p /var/run/prosody /var/lib/prosody
chown prosody:prosody /var/run/prosody /var/lib/prosody 2>/dev/null || true

sed \
  -e "s|__XMPP_DOMAIN__|${XMPP_DOMAIN}|g" \
  -e "s|__MUC_DOMAIN__|${MUC_DOMAIN}|g" \
  -e "s|__UPLOAD_DOMAIN__|${UPLOAD_DOMAIN}|g" \
  -e "s|__PUBLIC_BASE_URL__|${PUBLIC_BASE_URL}|g" \
  -e "s|__ADMIN_JID__|${ADMIN_JID}|g" \
  -e "s|__WEB_ORIGINS_LUA__|${WEB_ORIGINS_LUA}|g" \
  -e "s|__S2S_MODULE__|${S2S_MODULE}|g" \
  -e "s|__S2S_DISABLED__|${S2S_DISABLED}|g" \
  /etc/prosody/prosody.cfg.lua.template > /etc/prosody/prosody.cfg.lua

if command -v runuser >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ]; then
  exec runuser -u prosody -- prosody -F --config /etc/prosody/prosody.cfg.lua
fi
exec prosody -F --config /etc/prosody/prosody.cfg.lua
