# Architecture

## Option A — Single VPS (recommended)

```text
Browser (HTTPS / WSS)
   │  TCP 80 (ACME HTTP-01 + redirect) & TCP 443 (TLS)
   ▼
┌───────────────────────────────┐
│  Caddy (caddy:2-alpine)       │
│  ├─ /               -> /srv/web (static HTML/CSS/JS)
│  └─ /xmpp-websocket -> reverse_proxy prosody:5280
└──────────────┬────────────────┘
               │  private Docker bridge (xmpp_net)
               ▼
┌───────────────────────────────┐
│  Prosody XMPP                 │
│  ├─ 5280/tcp (internal only)  │
│  └─ 5222/tcp (STARTTLS C2S)   │
└───────────────────────────────┘
```

## Option B — Split hosting (GitHub Pages + VPS)

```text
Browser ──HTTPS──▶ GitHub Pages (serves web/)
   │
   └──────WSS────▶ Caddy on VPS (443) ──▶ Prosody (internal 5280)
```

Split hosting works cleanly because XMPP supports WebSocket transport (RFC 7395) and Prosody enforces an explicit origin allowlist (`cross_domain_websocket`). The trade-off is maintaining DNS/TLS on the VPS anyway (browsers block plain `ws://` from HTTPS GitHub Pages), plus matching `WEB_ORIGIN` across two deploys.

## Ports

| Port | Exposed publicly? | Purpose |
|---|---|---|
| `80/tcp` | Yes | Let's Encrypt HTTP-01 certificate validation and HTTP-to-HTTPS redirect |
| `443/tcp` | Yes | Static web UI (single-VPS mode) and `wss://<domain>/xmpp-websocket` |
| `5222/tcp` | Optional | Native desktop/mobile XMPP clients (STARTTLS required) |
| `5269/tcp` | No (off by default) | XMPP federation (`ALLOW_S2S=true` and add port mapping to enable) |
| `5280/tcp` | **No** | Internal Prosody HTTP/WebSocket port reachable only from Caddy |

## Security defaults

- `allow_registration = false` (accounts are created only via `./scripts/xmpp-ctl.sh adduser`).
- `authentication = "internal_hashed"` (hashed credentials stored in the `prosody_data` volume).
- `c2s_require_encryption = true`, `s2s_require_encryption = true`, and `allow_unencrypted_plain_auth = false`.
- `entrypoint.sh` validates `XMPP_DOMAIN`, `MUC_DOMAIN`, `ADMIN_JID`, and every `WEB_ORIGIN` entry before writing `/etc/prosody/prosody.cfg.lua`.
- The web client validates WebSocket URLs (`wss://` only, except loopback `ws://`), clears passwords from inputs and memory right after sending SASL `PLAIN`, and renders all incoming text with `textContent` (no `innerHTML`).
