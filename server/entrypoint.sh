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
# Base URL Prosody advertises for XEP-0363 upload slots. Defaults to the dedicated
# upload origin. Note the `:-`: Compose always exports this variable, passing an
# empty string when it is unset in .env, and `${VAR-}` would not catch that.
UPLOAD_BASE_URL="${UPLOAD_BASE_URL:-https://${UPLOAD_DOMAIN}}"
ADMIN_JID="${ADMIN_JID:-}"
WEB_ORIGIN="${WEB_ORIGIN:-}"
ALLOW_S2S="${ALLOW_S2S:-false}"
MAM_RETENTION="${MAM_RETENTION:-1w}"
PROSODY_ADMIN_TOKEN="${PROSODY_ADMIN_TOKEN:-}"

# Strip a single trailing slash if provided.
PUBLIC_BASE_URL="${PUBLIC_BASE_URL%/}"
UPLOAD_BASE_URL="${UPLOAD_BASE_URL%/}"

HOST_RE='^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'
JID_RE='^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'
ORIGIN_RE='^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$'
MAM_RE='^(off|never|[1-9][0-9]{0,3}[dwmy])$'
TOKEN_RE='^[A-Za-z0-9._~+/=-]{32,128}$'

require_match "XMPP_DOMAIN" "$XMPP_DOMAIN" "$HOST_RE"
require_match "MUC_DOMAIN" "$MUC_DOMAIN" "$HOST_RE"
require_match "UPLOAD_DOMAIN" "$UPLOAD_DOMAIN" "$HOST_RE"
require_match "PUBLIC_BASE_URL" "$PUBLIC_BASE_URL" "$ORIGIN_RE"
if [ -n "$UPLOAD_BASE_URL" ]; then
  require_match "UPLOAD_BASE_URL" "$UPLOAD_BASE_URL" "$ORIGIN_RE"
fi
if [ "$UPLOAD_BASE_URL" = "https://${XMPP_DOMAIN}" ] && [ "$UPLOAD_DOMAIN" != "$XMPP_DOMAIN" ]; then
  echo "Warning: UPLOAD_BASE_URL is the chat apex, so the dedicated upload origin" >&2
  echo "         (${UPLOAD_DOMAIN}) will still be built and certified but never advertised." >&2
fi
require_match "ADMIN_JID" "$ADMIN_JID" "$JID_RE"
require_match "MAM_RETENTION" "$MAM_RETENTION" "$MAM_RE"

if [ -n "$PROSODY_ADMIN_TOKEN" ]; then
  require_match "PROSODY_ADMIN_TOKEN" "$PROSODY_ADMIN_TOKEN" "$TOKEN_RE"
fi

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

if [ "$MAM_RETENTION" = "off" ]; then
  MAM_MODULE=""
  MAM_CONFIG="-- MAM disabled (MAM_RETENTION=off)."
  MUC_MAM_CONFIG=""
else
  MAM_MODULE='    "mam";'
  MAM_CONFIG="archive_expires_after = \"${MAM_RETENTION}\""
  MUC_MAM_CONFIG='    modules_enabled = { "muc_mam" }'
fi

if [ -n "$PROSODY_ADMIN_TOKEN" ]; then
  PROVISION_CONFIG="    modules_enabled = { \"internal_provision\" }\n    internal_provision_token = \"${PROSODY_ADMIN_TOKEN}\""
else
  PROVISION_CONFIG="    -- internal_provision disabled (set PROSODY_ADMIN_TOKEN to enable auth-bridge provisioning)."
fi

mkdir -p /var/run/prosody /var/lib/prosody
chown prosody:prosody /var/run/prosody /var/lib/prosody 2>/dev/null || true

# Write generated config readable only by prosody since it may hold internal_provision_token.
umask 077
awk \
  -v xmpp_domain="$XMPP_DOMAIN" \
  -v muc_domain="$MUC_DOMAIN" \
  -v upload_domain="$UPLOAD_DOMAIN" \
  -v public_base_url="$PUBLIC_BASE_URL" \
  -v upload_base_url="$UPLOAD_BASE_URL" \
  -v admin_jid="$ADMIN_JID" \
  -v web_origins_lua="$WEB_ORIGINS_LUA" \
  -v s2s_module="$S2S_MODULE" \
  -v s2s_disabled="$S2S_DISABLED" \
  -v mam_module="$MAM_MODULE" \
  -v mam_config="$MAM_CONFIG" \
  -v muc_mam_config="$MUC_MAM_CONFIG" \
  -v provision_config="$PROVISION_CONFIG" \
  '{
    gsub(/__XMPP_DOMAIN__/, xmpp_domain)
    gsub(/__MUC_DOMAIN__/, muc_domain)
    gsub(/__UPLOAD_DOMAIN__/, upload_domain)
    gsub(/__PUBLIC_BASE_URL__/, public_base_url)
    gsub(/__UPLOAD_BASE_URL__/, upload_base_url)
    gsub(/__ADMIN_JID__/, admin_jid)
    gsub(/__WEB_ORIGINS_LUA__/, web_origins_lua)
    gsub(/__S2S_MODULE__/, s2s_module)
    gsub(/__S2S_DISABLED__/, s2s_disabled)
    gsub(/__MAM_MODULE__/, mam_module)
    gsub(/__MAM_CONFIG__/, mam_config)
    gsub(/__MUC_MAM_CONFIG__/, muc_mam_config)
    gsub(/__PROVISION_CONFIG__/, provision_config)
    print
  }' /etc/prosody/prosody.cfg.lua.template > /etc/prosody/prosody.cfg.lua
chmod 600 /etc/prosody/prosody.cfg.lua
chown prosody:prosody /etc/prosody/prosody.cfg.lua 2>/dev/null || true
umask 022

if command -v runuser >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ]; then
  exec runuser -u prosody -- prosody -F --config /etc/prosody/prosody.cfg.lua
fi
exec prosody -F --config /etc/prosody/prosody.cfg.lua
