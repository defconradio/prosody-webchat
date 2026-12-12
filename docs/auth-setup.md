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

   > **Live value for `xmpp.lat`** (read back from the Firebase Admin API):
   > ```json
   > ["localhost","xmpp-lat.firebaseapp.com","xmpp-lat.web.app","xmpp.lat","www.xmpp.lat"]
   > ```
   > `xmpp-lat.firebaseapp.com` and `xmpp-lat.web.app` are added automatically by Firebase for the project's own hosting. The **MUC domain is deliberately absent** — `conference.xmpp.lat` is a Prosody-internal component name, not a browser origin, so it must never be added here.

   > **Verify the enabled providers from the command line.** The `/account/` page renders a **"Continue with Google"** button (`signInWithPopup` with `GoogleAuthProvider`), and a disabled provider fails only at click time — not at page load or build time. Read the IdP configuration back with a service-account access token:
   > ```bash
   > curl -sS "https://identitytoolkit.googleapis.com/v2/projects/${PROJECT_ID}/defaultSupportedIdpConfigs" \
   >   -H "Authorization: Bearer ${ACCESS_TOKEN}" | jq '.defaultSupportedIdpConfigs[].name'
   > ```
   > **Live value for `xmpp-lat`:**
   > ```json
   > ["projects/195087727816/defaultSupportedIdpConfigs/google.com"]   // enabled: true
   > ```
   > `email` (password required) is enabled as well, confirmed via `/config` → `signIn.email`. Note that the `/config` endpoint does **not** list Google — a single-provider project still needs the separate `defaultSupportedIdpConfigs` call to confirm it.
   >
   > The response includes the OAuth `clientId` and `clientSecret`. Treat it as a credential: do not paste the output into chat, tickets or logs.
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
   chmod 640 secrets/firebase-sa.json
   chown 1000:1000 secrets/firebase-sa.json   # auth-bridge runs as uid 1000 (node)
   ```
   The filename is free-form — the Compose file mounts it at the fixed container path `/run/secrets/firebase-sa.json`, so only the `FIREBASE_SA_JSON` value in `.env` must match. See §6 for the ownership detail; **`600` owned by your own user will crash-loop `auth-bridge` with `EACCES`.**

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
   - **DMARC** `TXT` record at `_dmarc.<your-domain>`. Start monitor-only — `v=DMARC1; p=none; rua=mailto:...` — and tighten only after reports confirm legitimate mail passes. See the DNS section below.
2. Create a **Sending access** (send-only) API key restricted to that verified domain and set `RESEND_API_KEY` and `RESEND_FROM` in `.env`.

## 4. Cloudflare Turnstile (recommended before going public)

Because `POST /auth/send-reset` is unauthenticated, IP rate limiting alone cannot stop distributed bots from burning your Resend quota.

1. Create a Turnstile widget in Cloudflare for your chat hostname.
2. Put the **Site Key** in `web/config.js` (`turnstileSiteKey`).
3. Put the **Secret Key** in `.env` (`TURNSTILE_SECRET_KEY`).

When `TURNSTILE_SECRET_KEY` is set, `auth-bridge` requires a valid Turnstile token on both `/auth/send-reset` and `/auth/send-verification`. Per-user verification cooldowns and per-email reset cooldowns are stored in Firestore (`rate_limits/*`) so container restarts do not reset them.

## 5. Prosody version pinning

`docker-compose.yml` pins an **exact** Prosody release:

```yaml
image: prosodyim/prosody:13.0
```

> **Do not use a floating tag.** The `prosodyim/prosody` repository publishes only `trunk`, `13.0`, `0.12` and `0.11` — there is **no `latest` tag**, so `image: prosodyim/prosody:latest` fails with `not found`. `trunk` is a rolling nightly that can change config semantics without notice, so it is unsuitable for a production deployment.

### What is currently running

| Item | Value |
|---|---|
| Image tag | `prosodyim/prosody:13.0` |
| Digest | `sha256:a16187c6d836237a507184985c902cd4e58267390df23ebd6d111b0c30916d01` |
| Build | `Prosody 13.0 nightly build 109 (2026-11-27)` |
| Upstream release line | Prosody **13.0** — the current stable major release |

`13.0` is the newest stable line: `trunk` is build `2118 (2026-12-10)`, i.e. a rolling development snapshot that is *newer* than the `13.0` image but is **not** a release.

### Are we on the latest?

**Yes — `13.0` is current, and there is nothing newer to move to.**

| Source | Latest | Date |
|---|---|---|
| `prosodyim/prosody` stable tag | **`13.0`** | 2026-12-03 |
| `prosodyim/prosody` rolling tag | `trunk` | 2026-12-11 |
| Docker Hub tags published | `trunk`, `13.0`, `0.12`, `0.11` | — |

Docker Hub is authoritative here: the image repository publishes **no other stable tag**. The only reasons to move are (a) a `13.1`/`14.0` tag appearing, or (b) explicitly accepting a nightly by switching to `trunk` — which is deliberately *not* recommended for this deployment, because `trunk` can change configuration semantics between builds and this stack has already been broken once by a Prosody version/config mismatch.

Re-check with:
```bash
curl -sS "https://hub.docker.com/v2/repositories/prosodyim/prosody/tags?page_size=25" \
  | jq -r '.results[] | "\(.name)\t\(.last_updated)"' | sort
```

### Checking what you are running

```bash
docker compose exec -T prosody prosodyctl about
docker image inspect prosodyim/prosody:13.0 --format '{{index .RepoDigests 0}}'
```

### Upgrading Prosody

1. Read the upstream release notes for the new major version — **13.x changed several configuration options** (see below).
2. Update the tag in `docker-compose.yml`.
3. Pull, recreate, and verify:
   ```bash
   docker compose pull prosody
   docker compose up -d prosody
   docker compose exec -T prosody prosodyctl check config
   docker compose logs prosody --tail=50
   ```
4. `prosodyctl check config` must report **no deprecation warnings** and no errors.

### Prosody 13 configuration changes (breaking)

These are the changes that affect this stack. Do not copy a pre-13.0 `prosody.cfg.lua` into a 13.0 server.

| Old (≤ 0.12) | Prosody 13 replacement | Notes |
|---|---|---|
| `cross_domain_websocket = {...}` | `http_cors_override = { websocket = { origins = {...}; enabled = true; }; }` | The old option is **silently ignored** in 13.0 — it is only logged as deprecated, never enforced. Keeping it means WebSocket CORS is effectively open. |
| `daemonize = false` | *(remove)* | Use the `-F` / `--foreground` command-line flag; the container already does this. |
| `plugin_paths` must include the custom module directory | `plugin_paths = { "/usr/local/lib/prosody-modules" }` | Prosody 13 keeps bundled modules in `/usr/lib/prosody/modules`, and `setup_plugindir()` *prepends* your paths to that default. A custom module bind-mounted outside the image is invisible unless `plugin_paths` names it. |
| TLS cipher strings | `tls_profile` / `tls_profile_version` | 13.0 negotiates TLS via named profiles. The default is `intermediate` (TLS 1.2+). The `modern` profile is TLS 1.3-only and adds the post-quantum `X25519MLKEM768` curve, which older clients may not support. |

## 6. Configure `.env`, MAM retention, and start the stack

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

The table below is the **live configuration of `xmpp.lat`**, verified with `dig`. Hostnames are shown for the real deployment; substitute your own domain everywhere.

| Record | Type | Value | Required? | Purpose |
|---|---|---|---|---|
| `xmpp.lat` | A | `46.166.172.117` | **Yes** | Canonical apex. Must be the same domain as `RESEND_FROM`. |
| `www.xmpp.lat` | A | `46.166.172.117` | Recommended | Second Firebase authorized domain; Caddy 308-redirects it to the apex. |
| `upload.xmpp.lat` | A | `46.166.172.117` | Recommended | Hostname used by the XEP-0363 file-share component. |
| `_xmpp-client._tcp.xmpp.lat` | SRV | `0 0 5222 xmpp.lat.` | Recommended | Native XMPP clients (Conversations, Monal, Dino, Gajim). |
| `xmpp.lat` | TXT (SPF) | `v=spf1 include:spf.privateemail.com ~all` | **Yes** | Authorizes the mail provider. |
| `resend._domainkey.xmpp.lat` | TXT | *(Resend-provided DKIM key)* | **Yes** | Signs outgoing mail. |
| `_dmarc.xmpp.lat` | TXT | `v=DMARC1; p=none; rua=mailto:dmarc@dmarc.report; ruf=mailto:dmarc@dmarc.report; fo=1; pct=100` | Recommended | Monitor-only policy **with reporting enabled** — see the note below. |
| `_dmarc.send.xmpp.lat` | TXT | same value as `_dmarc` | Optional | Explicit record for Resend's return-path subdomain. Not strictly required — `send.xmpp.lat` shares the `xmpp.lat` organizational domain, so it already inherits `_dmarc.xmpp.lat`. This just makes the policy explicit and lets you tighten the sending subdomain independently. |
| `xmpp.lat` | MX | `mx1.privateemail.com` / `mx2.privateemail.com` | Optional | Inbound mail. Not needed for sending. |

#### Records deliberately *not* configured

| Record | Why it is absent |
|---|---|
| `conference.xmpp.lat` (A/SRV) | `MUC_DOMAIN` is only a Prosody-internal component name. It needs no DNS record, is not a Firebase authorized domain, and is not a Cloudflare record. Clients reach rooms through the main domain. |
| `_xmpp-server._tcp.xmpp.lat` | Only needed for server-to-server federation (`ALLOW_S2S=true` and the `5269` port mapping). |
| `_xmpp-client._tcp.conference.xmpp.lat` | Optional MUC SRV; not required for clients to join rooms. |
| `_xmpp-server._tcp.upload.xmpp.lat` | Optional; the file-share component is already reachable through Caddy. |
| `upload.xmpp.lat` (TLS) | `upload.xmpp.lat` is **not** a public HTTPS origin. Uploads are served by Caddy at `https://xmpp.lat/file_share/`; `UPLOAD_DOMAIN` is only the internal `Host:` header Prosody matches. The A record exists so the hostname resolves, but nothing listens on 443 for it. |

#### Tightening DMARC

`_dmarc.xmpp.lat` is deliberately at `p=none`: it **reports** spoofing but does not block it. This is the correct first stage, and it is not optional — the record previously had no `rua=` at all, so no reports had ever been collected and there was no evidence that any legitimate sender passes DMARC.

**Stage 1 (current):** `p=none` with `rua=`/`ruf=` reporting. Collect reports for ~2 weeks. Check that every legitimate source — Resend for outbound signup mail, and the mail provider for everything else — shows `dmarc=pass`.

**Stage 2:** after the reports are clean, tighten to:

```text
v=DMARC1; p=quarantine; rua=mailto:dmarc@dmarc.report; ruf=mailto:dmarc@dmarc.report; fo=1; adkim=r; aspf=r;
```

**Stage 3:** only after `quarantine` has run cleanly for a few weeks:

```text
v=DMARC1; p=reject; rua=mailto:dmarc@dmarc.report; ruf=mailto:dmarc@dmarc.report; fo=1; adkim=r; aspf=r;
```

Apply each stage to `_dmarc` and, if you created it, to `_dmarc.send` as well. Because both names share the `xmpp.lat` organizational domain, updating `_dmarc` alone is sufficient; the extra record simply makes the sending subdomain explicit.

> **Reporting address.** `dmarc@dmarc.report` is a free aggregate-report collector, chosen because it needs no mailbox of your own. Do not substitute an address at your own domain unless you have actually created that mailbox — if it does not exist, the reports are silently discarded and you get no signal without any error.
>
> **Do not infer mailbox existence from an SMTP probe.** Querying `mx1.privateemail.com` with `RCPT TO` for a non-existent address returns `450 4.1.1 unverified address: Mailbox might be disabled` — but it returns the *identical* response for a deliberately bogus address, because that is the provider's generic anti-abuse/greylisting reply to an untrusted sending IP. A `450` therefore proves nothing about whether a mailbox exists. Verify a mailbox by delivering a real message to it and confirming it arrives.

#### Troubleshooting the Namecheap DNS UI

Namecheap's **Advanced DNS** panel does not always list every TXT record plainly. If a record you know is published does not appear in the UI, check it against the authoritative nameservers before concluding it was deleted:

```bash
# authoritative answer from Namecheap's own nameservers (dns1/dns2.registrar-servers.com)
dig +short TXT _dmarc.xmpp.lat @dns1.registrar-servers.com
dig +short TXT _dmarc.send.xmpp.lat @dns1.registrar-servers.com

# and from two public resolvers to rule out caching
dig +short TXT _dmarc.xmpp.lat @1.1.1.1
dig +short TXT _dmarc.xmpp.lat @8.8.8.8
```

If all four return the record, it is published and working — the UI is simply not showing it, and re-adding it will fail with a duplicate-host conflict. Namecheap also renders TXT hosts fully qualified in some views (`_dmarc.send.xmpp.lat` rather than `_dmarc.send`) and groups records by type, so a row may be present but collapsed or filtered out of view.

#### Verify the mail path

Resend aligns via DKIM under its own selector (`resend._domainkey`), and its envelope sender is the `send.xmpp.lat` subdomain, which carries its own SPF. The apex SPF record therefore does **not** cover Resend, and adding `include:amazonses.com` to it would be wrong. Confirm alignment by sending to a header-echo service and checking for `dmarc=pass`.

#### Verifying the setup

```bash
dig +short A xmpp.lat
dig +short SRV _xmpp-client._tcp.xmpp.lat
dig +short TXT xmpp.lat          # SPF
dig +short TXT _dmarc.xmpp.lat    # DMARC
dig +short TXT resend._domainkey.xmpp.lat   # DKIM
```

A common failure is a `www.` subdomain being used for `RESEND_FROM`: most mail providers treat `example.com` and `www.example.com` as **different domains**, and a send-only key that accepts one will reject the other with `403 This API key is not authorized to send emails from ...`.

## 7. Schedule suspension / deletion sync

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

## 8. Backups

`prosody_data` is the **only** place on the host that holds user data, and until this script existed there was no backup of it at all. Losing that volume means losing every account, handle mapping and MAM archive, and it cannot be rebuilt from Firebase — Firebase holds credentials, not XMPP password hashes.

| Volume | Contains | Recoverable without a backup? |
|---|---|---|
| `prosody_data` | Salted XMPP password hashes (`accounts/`), admin roles (`account_roles/`), MAM archives, XEP-0363 uploaded files, upload quota counters | **No** — users would have to re-register and re-claim handles |
| `caddy_data` | Let's Encrypt certificates and the ACME account key | Yes, but re-issuing hits Let's Encrypt rate limits |
| Host `.env` + `secrets/` | Provisioning token, Resend and Turnstile keys, Firebase service account | **No** |

### One-time setup

```bash
mkdir -p ~/.config/prosody-webchat
openssl rand -base64 48 > ~/.config/prosody-webchat/backup.passphrase
chmod 600 ~/.config/prosody-webchat/backup.passphrase
```

> **Losing the passphrase makes every archive permanently unreadable.** It is not recoverable and it is not stored anywhere else. Copy it to a password manager or offline medium **before** relying on any backup — an unreadable backup is worse than no backup, because it creates false confidence.

### Taking a backup

```bash
./scripts/backup.sh backup      # write an encrypted archive to ./backups
./scripts/backup.sh list        # list local archives, oldest first
./scripts/backup.sh verify <file>   # decrypt and check structure + sha256
./scripts/backup.sh restore <file>  # restore prosody_data (stops Prosody first)
```

`backup` archives `prosody_data`, `caddy_data` and the host config, encrypts with **gpg AES256** (`--s2k-digest-algo SHA512`), verifies what it just wrote, and prunes to the newest 14 archives.

Notes on the implementation:

- `tar` runs inside the pinned `prosodyim/prosody:13.0` image, which already carries `tar`, `find`, `chown` and is already local — no extra image is pulled. The container runs as root so it can read `/etc/prosody/certs`, which is mode `0700 prosody:ssl-cert`.
- `tar` output is piped through `gzip` on the **host**, and gpg encrypts with `--compress-algo none` so the payload is not compressed twice.
- The Prosody unix socket (`prosody.sock`) cannot be archived. `tar` prints `socket ignored` and exits `0` — the message is expected and harmless.
- Archives are written to a `.part` file and only renamed after verification, so an interrupted run cannot leave a truncated file that looks like a valid backup.
- A `.sha256` sidecar is written next to each archive and checked by `verify`.

### Scheduling

```cron
17 3 * * * cd /home/deploy/prosody-webchat && ./scripts/backup.sh backup >> /home/deploy/prosody-webchat/logs/backup.log 2>&1
```

Adjust the clone path. `mkdir -p logs` first — the deploying user cannot write to `/var/log`.

Override the defaults with `BACKUP_DIR`, `BACKUP_PASSPHRASE_FILE` and `BACKUP_RETENTION` (defaults: `./backups`, `~/.config/prosody-webchat/backup.passphrase`, `14`).

### Off-host copy (this is the part that matters)

A backup on the same disk as the data does not survive disk failure, ransomware, or a `rm -rf` mistake. Add a second step that copies archives somewhere else:

```bash
# example: pull archives from the VPS to a local machine
rsync -av --remove-source-files bashrack:~/prosody-webchat/backups/ ~/prosody-backups/

# or push from the VPS with rclone to object storage
rclone copy ~/prosody-webchat/backups/ remote:prosody-backups/
```

Do **not** use `--remove-source-files` unless you have confirmed the destination copy verifies. Leave local retention slightly higher than remote retention so a failed copy is visible before the local archive is pruned.

### Restore procedure

`restore` verifies the archive **before** stopping anything, then stops Prosody, wipes and repopulates `prosody_data` with the correct ownership (`100:102`), restarts, and smoke-tests with `prosodyctl about`. If the archive is corrupt it fails without touching the running service.

```bash
./scripts/backup.sh restore backups/prosody-webchat-20261212T205320.tar.gz.gpg
./scripts/xmpp-ctl.sh status
docker compose exec -T prosody prosodyctl shell <<< 'user:list("xmpp.lat")'
```

Then confirm a real account can still authenticate — a restore that returns account files with the wrong ownership will list users but fail login.

> **`restore` recovers `prosody_data` only.** `caddy_data` and the host config are in the archive for manual recovery: extract with `gpg -d <file> | tar xzf - -C <dir>` and copy `caddy_data/` or `host/` back yourself. This is deliberate — overwriting `.env` or the certificates automatically during an emergency is more likely to hurt than help.

### Restore drill

A backup that has never been restored is a hypothesis, not a backup. The procedure above was validated end to end: the volume was wiped to zero files, restored from an archive, and the resulting `accounts/admin.dat` and `account_roles/admin.dat` matched the pre-wipe **md5sums exactly** with ownership `prosody:prosody`. Repeat this against a scratch volume after any change to this script:

```bash
# worst case is data loss, so test it before you need it
docker compose stop prosody
docker run --rm --entrypoint sh -v prosody-webchat_prosody_data:/d prosodyim/prosody:13.0 \
  -c 'find /d -mindepth 1 -delete'
./scripts/backup.sh restore backups/<newest>.tar.gz.gpg
```

## 9. Password model note for community members

- **Forgot web account password** resets the **Firebase portal login only**; it does **not** alter an already-issued XMPP chat app-password.
- **Rotate XMPP password** (inside `/account/`) generates a fresh 24-byte random app-password, disconnects all currently connected browsers/phones/desktop clients, displays the new password once, and never stores it in plain text.
