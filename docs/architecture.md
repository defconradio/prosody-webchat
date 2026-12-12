# Architecture

## Option A — Single VPS (recommended)

```text
Browser (HTTPS / WSS)
   │  TCP 80 (ACME HTTP-01 + redirect) & TCP 443 (TLS)
   ▼
┌──────────────────────────────────────────────────────────┐
│  Caddy (caddy:2-alpine)                                  │
│  ├─ /                   -> /srv/web (Converse.js, strict │
│  │                         script-src 'self' CSP)        │
│  ├─ /account/*          -> /srv/web/account (scoped CSP  │
│  │                         for Firebase + Turnstile)     │
│  ├─ /auth/*             -> reverse_proxy auth-bridge:3001│
│  ├─ /xmpp-websocket     -> reverse_proxy prosody:5280    │
│  ├─ /file_share/*       -> reverse_proxy prosody:5280    │
│  │                         (sandboxed download headers)  │
│  └─ /internal_provision*, /http-bind* -> 404             │
└──────────────┬───────────────────────────┬───────────────┘
               │ private xmpp_net          │ private xmpp_net
               ▼                           ▼
┌────────────────────────────┐   ┌─────────────────────────┐
│  auth-bridge (Node 22,     │   │  Prosody XMPP           │
│  stateless, read-only fs)  │──▶│  ├─ 5280/tcp (internal) │
│  ├─ Firebase Admin SDK     │   │  │   /internal_provision│
│  └─ Resend REST API        │   │  └─ 5222/tcp (STARTTLS) │
└──────────────┬─────────────┘   └─────────────────────────┘
               │ outbound HTTPS
               ▼
   Firebase Auth / Firestore / Resend / Turnstile
```

## Option B — Split hosting (GitHub Pages + VPS)

```text
Browser ──HTTPS──────────▶ GitHub Pages (serves web/ and web/account/)
   │
   └──────WSS / HTTPS────▶ Caddy on VPS (443) ──▶ Prosody & auth-bridge
```

## Ports

| Port | Exposed publicly? | Purpose |
|---|---|---|
| `80/tcp` | Yes | Let's Encrypt HTTP-01 certificate validation and HTTP-to-HTTPS redirect |
| `443/tcp` | Yes | Static UI, `/account/`, `/auth/*`, `wss://<domain>/xmpp-websocket`, and `/file_share/*` |
| `5222/tcp` | Optional | Native desktop/mobile XMPP clients (STARTTLS required) |
| `5269/tcp` | No (off by default) | XMPP federation (`ALLOW_S2S=true` and add port mapping to enable) |
| `5280/tcp` | **No** | Internal Prosody HTTP port (WebSocket, File Share, `/internal_provision/*`) |
| `3001/tcp` | **No** | Internal `auth-bridge` HTTP port reachable only from Caddy |

## Data boundaries

- **Off-VPS (Firebase Auth & Firestore):** Email addresses, Google OAuth links, Firebase login credentials, permanent `users/{uid}` ↔ `handles/{localpart}` mapping, revoked-handle tombstones (`status: "revoked"`), and email cooldown records (`rate_limits/*`).
- **On-VPS (`prosody_data` volume only — no local SQL auth DB):** Roster, MUC state, optional MAM archives (controlled by `MAM_RETENTION`), uploaded files (expiring after 7 days), and Prosody's salted password hashes (`internal_hashed`) for provisioned random XMPP app-passwords. Plaintext XMPP passwords are returned once and never stored.

## Internal provisioning API

`server/modules/mod_internal_provision.lua` calls Prosody core `core.usermanager` with constant-time Bearer token verification (`util.hashes.equals`) against `PROSODY_ADMIN_TOKEN`. Stock `mod_http_admin_api` was intentionally not used because upstream `PUT /users/*` does not create users or set passwords (it only manages invites, roles, display names, and enabled flags).
