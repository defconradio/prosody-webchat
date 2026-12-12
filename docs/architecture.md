# Architecture

## Option A — Single VPS (recommended)

```text
Browser (HTTPS / WSS)
   │  TCP 80 (ACME HTTP-01 + redirect) & TCP 443 (TLS)
   ▼
┌─────────────────────────────────────────┐
│  Caddy (caddy:2-alpine)                 │
│  ├─ /               -> /srv/web (Converse.js static bundle)
│  ├─ /xmpp-websocket -> reverse_proxy prosody:5280
│  └─ /file_share/*   -> reverse_proxy prosody:5280 (sandboxed download headers)
└────────────────────┬────────────────────┘
                     │  private Docker bridge (xmpp_net)
                     ▼
┌─────────────────────────────────────────┐
│  Prosody XMPP                           │
│  ├─ 5280/tcp (internal only)            │
│  └─ 5222/tcp (STARTTLS C2S)             │
└─────────────────────────────────────────┘
```

## Option B — Split hosting (GitHub Pages + VPS)

```text
Browser ──HTTPS──▶ GitHub Pages (serves web/ + fetched Converse.js bundle)
   │
   └──────WSS/HTTPS──▶ Caddy on VPS (443) ──▶ Prosody (internal 5280)
```

Split hosting works cleanly because XMPP supports WebSocket transport (RFC 7395) and Prosody enforces an explicit origin allowlist (`cross_domain_websocket`). The trade-off is maintaining DNS/TLS on the VPS anyway (browsers block plain `ws://` from HTTPS GitHub Pages), plus matching `WEB_ORIGIN` across two deploys.

## Ports

| Port | Exposed publicly? | Purpose |
|---|---|---|
| `80/tcp` | Yes | Let's Encrypt HTTP-01 certificate validation and HTTP-to-HTTPS redirect |
| `443/tcp` | Yes | Converse.js UI (single-VPS mode), `wss://<domain>/xmpp-websocket`, and `/file_share/*` |
| `5222/tcp` | Optional | Native desktop/mobile XMPP clients (STARTTLS required) |
| `5269/tcp` | No (off by default) | XMPP federation (`ALLOW_S2S=true` and add port mapping to enable) |
| `5280/tcp` | **No** | Internal Prosody HTTP/WebSocket/File Share port reachable only from Caddy |

## Security defaults

- `allow_registration = false` (accounts are created via `./scripts/xmpp-ctl.sh adduser` until the verified auth bridge in `TODO.md` is added).
- `authentication = "internal_hashed"` (SCRAM-compatible hashed credentials stored in `prosody_data`).
- `c2s_require_encryption = true`, `s2s_require_encryption = true`, and `allow_unencrypted_plain_auth = false`.
- `scripts/fetch-converse.sh` pins an exact `converse.js` version and checks its SHA-512 hash against npm's published integrity digest before extracting into `web/vendor/converse/`.
- `server/Caddyfile` serves scripts strictly from `'self'` and applies `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, and `Content-Disposition: attachment` on `/file_share/*` responses so uploaded files cannot execute scripts on the chat origin.
- `server/entrypoint.sh` validates `XMPP_DOMAIN`, `MUC_DOMAIN`, `UPLOAD_DOMAIN`, `PUBLIC_BASE_URL`, `ADMIN_JID`, and every `WEB_ORIGIN` entry before writing `/etc/prosody/prosody.cfg.lua`.
- `web/bootstrap.js` allows only `wss://` WebSocket URLs (except `ws://` on loopback dev hosts) and validates optional domain/room overrides from `web/config.js`.
