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

## Message retention and cleanup

`MAM_RETENTION=off` is the production default. Prosody therefore does not load
`mod_mam` or `mod_muc_mam`, so it does not create new 1:1 or room message
archives. Messages still pass through Prosody for delivery, and an offline queue
may hold an undelivered message temporarily until the recipient reconnects.

OMEMO encrypts message **content** end to end. Prosody still sees connection and
routing metadata such as JIDs, timestamps, room membership, transfer sizes, and
client IPs. Without OMEMO, the server operator can also read message content
while Prosody processes it. TLS/WSS alone protects the network hop; it is not
end-to-end encryption.

HTTP-upload files expire after 7 days through Prosody's file-share module.
Account deletion is handled by the revocation sync described below, not by the
message-retention setting.

## Scheduled jobs

There are three operating-system cron jobs:

```cron
*/10 * * * * cd <repo> && ./scripts/xmpp-ctl.sh sync-revocations >> <repo>/logs/sync-revocations.log 2>&1
17 3 * * * cd <repo> && ./scripts/backup.sh backup >> <repo>/logs/backup.log 2>&1
*/10 * * * * cd <repo> && ./scripts/xmpp-ctl.sh purge-erasure-backups >> <repo>/logs/purge-erasure-backups.log 2>&1
```

- The 10-minute job synchronizes disabled/deleted Firebase users into Prosody.
  It deletes/revokes accounts and disconnects active sessions; it does
  **not** purge ordinary chat messages.
- The 03:17 job creates an encrypted backup and the backup script prunes local
  archives to the configured retention count (14 by default).
- The erasure-backup job sees self-service deletion requests created by
  `auth-bridge`. When one is pending it verifies a brand-new backup, keeps only
  that post-erasure backup, and then deletes the completed erasure job. It
  intentionally removes *all* older encrypted backups rather than trying to edit
  opaque archives in place.

There is no operating-system cron job for MAM deletion. When a finite
`MAM_RETENTION` duration is explicitly enabled, Prosody's own daily
`mod_mam` cleanup task deletes expired archive entries. When `MAM_RETENTION=off`,
that module is not loaded and no MAM cleanup task runs.

Changing MAM from a finite duration to `off` stops future archiving but does not
magically erase existing files or historical encrypted backups. A migration to
off should therefore purge the old Prosody archive stores, create one clean
backup, and delete older backups that still contain archived messages.

## Account erasure

The Account Portal provides a self-service erasure flow. It requires a fresh
Firebase sign-in (authenticated within the previous five minutes), explicit
permanent-action confirmation, and the current XMPP JID when one exists.

The bridge performs the live deletion in this order:

1. Prosody `deleteUser`, which disconnects sessions and runs
   `storagemanager.purge(username, host)`.
2. Delete `users/{uid}`, verification/reset cooldown records, and replace the
   handle document with a minimal permanent tombstone that contains no Firebase
   UID.
3. Queue a backend-only erasure job under a UID hash. While Firebase deletion
   is being reconciled it may temporarily contain the Firebase UID so the host
   worker can confirm whether Auth deletion succeeded; once confirmed, the
   worker replaces it with a UID-free pending marker.
4. Delete the Firebase Auth user.
5. The host-side erasure cron creates a clean backup and removes older
   encrypted backups, then deletes the completed erasure job.

The only retained identity fragment is the pseudonymous XMPP handle tombstone,
which is required to prevent that handle from being reclaimed by somebody else.
It no longer contains the Firebase UID, email, or account mapping.

Existing backups are not individually editable. Until the erasure cron finishes,
the current encrypted backup set remains encrypted, off the serving path, and
is not restored for normal operations. Once the clean post-erasure backup is
verified, all older local backups are removed.

## Internal provisioning API

`server/modules/mod_internal_provision.lua` calls Prosody core `core.usermanager` with constant-time Bearer token verification (`util.hashes.equals`) against `PROSODY_ADMIN_TOKEN`. Stock `mod_http_admin_api` was intentionally not used because upstream `PUT /users/*` does not create users or set passwords (it only manages invites, roles, display names, and enabled flags).
