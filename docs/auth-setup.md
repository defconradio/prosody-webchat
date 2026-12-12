# Self-Service Signup Setup (Firebase Auth + Firestore + Resend)

This stack handles community self-registration off-VPS for identities (`Firebase Auth` + `Firestore`) and email delivery (`Resend`), while `Prosody` stays closed to in-band XMPP registration (`allow_registration = false`, `"register"` disabled).

> **Note on data stored on the VPS:** Emails, Google OAuth identities, and Firebase passwords never touch the VPS. However, Prosody's `prosody_data` volume still stores **salted password hashes** (`internal_hashed`) for the provisioned random XMPP app-passwords alongside chat data (and MAM archives if enabled), so treat `prosody_data` backups as sensitive and encrypt them.

## Why `mod_internal_provision.lua` instead of `mod_http_admin_api`?

Upstream `mod_http_admin_api` (derived from Snikket's invite portal) requires `mod_tokenauth` plus extra community modules and does **not** expose direct user creation or password-set endpoints (`PUT /users/*` only edits `display_name`, `role`, and `enabled`). `server/modules/mod_internal_provision.lua` calls Prosody core `core.usermanager` directly with zero extra dependencies, constant-time Bearer token validation (`util.hashes.equals`), and strict fail-closed semantics:

- `POST /internal_provision/users/<username>` — create user (`201`, or `409` if already exists so pre-existing CLI accounts can never be hijacked)
- `PUT /internal_provision/users/<username>/password` — replace password and immediately disconnect active c2s sessions (`200`, or `404` if missing)
- `DELETE /internal_provision/users/<username>` — disconnect active c2s sessions and delete user (`200`, or `404` if missing)

It is served only on Prosody's private internal port `5280` (`xmpp_net`), and `server/Caddyfile` explicitly returns `404` for `/internal_provision/*` (and unused `/http-bind/*`).

## 1. Firebase project & Authentication

1. Create a Firebase project in the Firebase Console.
2. Open **Authentication → Sign-in method** and enable:
   - **Email/Password** (leave Email link optional)
   - **Google** (choose a support email and save)
3. Open **Authentication → Settings → Authorized domains** and add:
   - Your VPS chat domain (e.g. `chat.example.com`)
   - If using split GitHub Pages hosting, your Pages host (e.g. `defconradio.github.io`)
   - `localhost` / `127.0.0.1` only while testing locally
4. In **Google Cloud Console → APIs & Services → Credentials**, verify that your Web OAuth 2.0 client includes the exact Firebase handler callback URI:
   ```text
   https://<your-firebase-project-id>.firebaseapp.com/__/auth/handler
   ```
5. In **Project settings → General → Your apps**, register a **Web app** and copy the public client snippet (`apiKey`, `authDomain`, `projectId`, `appId`) into `web/config.js` under `window.XMPP_CONFIG.firebase`.
   *(These client identifiers are intentionally public; never paste service account JSON or `RESEND_API_KEY` into `web/`.)*
6. In **Project settings → Service accounts**, click **Generate new private key**, save it on your VPS at `./secrets/firebase-sa.json` (gitignored), and lock down permissions:
   ```bash
   mkdir -p secrets
   chmod 700 secrets
   chmod 600 secrets/firebase-sa.json
   ```

## 2. Firestore database & security rules

1. In Firebase Console, create a **Cloud Firestore** database in **Production mode** (pick a region close to your VPS).
2. Deploy `firestore.rules` from the repo root (via Firebase CLI `firebase deploy --only firestore:rules` or by pasting `firestore.rules` in **Firestore → Rules** and publishing):
   - `users/{uid}`: owner read-only (`request.auth.uid == uid`), no client writes.
   - `handles/{localpart}`: deny all client reads and writes.
   - `rate_limits/{key}`: deny all client reads and writes.
   - Everything else: default deny.

## 3. Resend domain verification (SPF, DKIM, DMARC)

1. In [Resend](https://resend.com/), add and verify the domain (or subdomain like `mail.chat.example.com`) you will send from:
   - **SPF** `TXT` record provided by Resend
   - **DKIM** `TXT` / `CNAME` records provided by Resend
   - **DMARC** `TXT` record at `_dmarc.<your-domain>`, starting with e.g. `v=DMARC1; p=quarantine; adkim=r; aspf=r;`
2. Create a **Sending access** (send-only) API key restricted to that verified domain and set `RESEND_API_KEY` and `RESEND_FROM` in `.env`.

## 4. Cloudflare Turnstile (recommended before going public)

Because `POST /auth/send-reset` is unauthenticated, IP rate limiting alone cannot stop distributed bots from burning your Resend quota.

1. Create a Turnstile widget in Cloudflare for your chat hostname.
2. Put the **Site Key** in `web/config.js` (`turnstileSiteKey`).
3. Put the **Secret Key** in `.env` (`TURNSTILE_SECRET_KEY`).

When `TURNSTILE_SECRET_KEY` is set, `auth-bridge` requires a valid Turnstile token on both `/auth/send-reset` and `/auth/send-verification`. Per-user verification cooldowns and per-email reset cooldowns are stored in Firestore (`rate_limits/*`) so container restarts do not reset them.

## 5. Configure `.env`, MAM retention, and start the stack

1. Generate an internal provisioning token:
   ```bash
   openssl rand -base64 36 | tr '+/' '-_' | tr -d '='
   ```
2. Copy `.env.example` to `.env` and fill in `SITE_ADDRESS`, `APP_BASE_URL`, `XMPP_DOMAIN`, `MUC_DOMAIN`, `UPLOAD_DOMAIN`, `PUBLIC_BASE_URL`, `ADMIN_JID`, `WEB_ORIGIN`, `PROSODY_ADMIN_TOKEN`, `FIREBASE_SA_JSON`, `RESEND_API_KEY`, `RESEND_FROM`, and optionally `TURNSTILE_SECRET_KEY`.

   > **Use the same domain everywhere.** `SITE_ADDRESS`, `APP_BASE_URL`, `XMPP_DOMAIN` and `PUBLIC_BASE_URL` must all point at the apex domain that you actually verified with your mail provider, and `RESEND_FROM` must be an address on that exact domain. A `www.` subdomain is a *different* domain to most mail providers: a send-only Resend key that accepts `no-reply@example.com` will reject `no-reply@www.example.com` with `403 This API key is not authorized to send emails from ...`. Verify before deploying:
   > ```bash
   > curl -sS -X POST https://api.resend.com/emails \
   >   -H "Authorization: Bearer $RESEND_API_KEY" -H "Content-Type: application/json" \
   >   -d '{"from":"Chat Accounts <no-reply@example.com>","to":["delivered@resend.dev"],"subject":"t","html":"<p>t</p>"}'
   > ```
   > A `200` means the sender domain is verified; `403` means it is not.

   > **`FIREBASE_SA_JSON` is the *host* path; the container path is fixed.** The Compose file mounts it read-only at `/run/secrets/firebase-sa.json` inside `auth-bridge`, so the host filename can be anything — only the `.env` value must match the file that actually exists. The `auth-bridge` container runs as uid `1000` (`node`) while the host file is usually owned by the deploying user, so the secret must be readable by uid `1000`:
   > ```bash
   > chmod 700 secrets && chmod 640 secrets/firebase-sa.json
   > sudo chown 1000:1000 secrets/firebase-sa.json
   > docker compose up -d --force-recreate auth-bridge   # recreate to pick up new ownership
   > ```
   > Without this the container crash-loops with `EACCES: permission denied, open '/run/secrets/firebase-sa.json'`.

3. Choose **MAM message archive retention** via `MAM_RETENTION`:
   - Short retention (default): `MAM_RETENTION=1w` (supports `1d`, `3d`, `1w`, `30d`, `6m`, `1y`, or `never`)
   - Disable server-side chat history completely (both 1:1 and MUC): `MAM_RETENTION=off`
4. Fetch the pinned Converse.js bundle and start containers:
   ```bash
   ./scripts/fetch-converse.sh
   docker compose up -d --build
   ```
5. Create the administrator account and grant it the admin role:
   ```bash
   ./scripts/xmpp-ctl.sh adduser admin@xmpp.lat
   docker compose exec -T prosody prosodyctl shell <<< 'user:set_role("admin@xmpp.lat", "xmpp.lat", "prosody:admin")'
   ```
6. Visit `https://<your-domain>/account/` to verify signup → email confirmation → handle claim → one-time app-password → **"Open chat in this browser"**.

### DNS records

Only the apex and `www` A records are strictly required; everything else is optional but recommended.

| Record | Type | Value | Required? |
|---|---|---|---|
| `<domain>` | A | VPS IP | **Yes** — must be the same domain as `RESEND_FROM` |
| `www.<domain>` | A | VPS IP | Recommended — a second authorized Firebase domain |
| `upload.<domain>` | A | VPS IP | Recommended — XEP-0363 file share discovery |
| `_xmpp-client._tcp.<domain>` | SRV | `0 0 5222 <domain>` | Recommended — native XMPP clients |
| `_xmpp-server._tcp.<domain>` | SRV | `0 0 5269 <domain>` | Only if `ALLOW_S2S=true` |

> **The MUC domain needs no DNS record.** `MUC_DOMAIN` (e.g. `conference.example.com`) is only a Prosody-internal component name — it is *not* a Firebase authorized domain, not a Cloudflare record, and does not need to resolve publicly. Clients reach rooms through the main domain. Likewise `conference.` does **not** belong in Firebase's *Authorized domains* list.

## 6. Schedule suspension / deletion sync

When you disable or delete a user in Firebase Auth, `auth-bridge` rejects their Firebase ID token immediately (`verifyIdToken(idToken, true)`), and running `sync-revocations` deletes their Prosody account, disconnects active XMPP sessions, and permanently tombstones `handles/{localpart}` as `status: "revoked"` (so nobody else can ever re-claim that handle).

Test with dry-run first:
```bash
./scripts/xmpp-ctl.sh sync-revocations --dry-run
./scripts/xmpp-ctl.sh sync-revocations
```

Run it every 10 minutes via `crontab -e` on the VPS (adjust `/opt/prosody-webchat` to your clone path):

```cron
*/10 * * * * cd /opt/prosody-webchat && ./scripts/xmpp-ctl.sh sync-revocations >> /opt/prosody-webchat/logs/sync-revocations.log 2>&1
```

> The log directory must be writable by the deploying user (the `deploy` user cannot write to `/var/log`), so use a path inside the clone and `mkdir -p logs` beforehand.

## 7. Password model note for community members

- **Forgot web account password** resets the **Firebase portal login only**; it does **not** alter an already-issued XMPP chat app-password.
- **Rotate XMPP password** (inside `/account/`) generates a fresh 24-byte random app-password, disconnects all currently connected browsers/phones/desktop clients, displays the new password once, and never stores it in plain text.
