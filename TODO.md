# Roadmap / TODO

## Completed (v1 self-service signup — Option A)

- [x] Closed Prosody in-band registration (`allow_registration = false`, `"register"` disabled).
- [x] Internal-only authenticated provisioning module (`server/modules/mod_internal_provision.lua`) bound to `xmpp_net` with constant-time Bearer token check.
- [x] Unused `/http-bind` (BOSH) and `/internal_provision/*` explicitly blocked (`404`) at Caddy.
- [x] Privacy-first MAM setting: `MAM_RETENTION=off` by default, with explicit finite-duration opt-in if server-side history is required.
- [x] Existing MAM and MUC archive stores purged; old encrypted backups replaced with a post-purge clean backup.
- [x] Self-service account erasure: reauthenticate recently, purge all live Prosody user storage, delete Firebase Auth and Firestore identity records, keep only a UID-free handle tombstone, and retire older encrypted backups through the erasure cron.
- [x] Stateless `auth-bridge` (`POST /send-verification`, `POST /send-reset`, `POST /claim-handle`, `POST /rotate-password`) with `verifyIdToken(idToken, true)`, transactional Firestore handle locking + rollback, persistent Firestore email cooldowns, generic `200` reset responses, and optional Cloudflare Turnstile verification.
- [x] Revocation/deletion sync script (`./scripts/xmpp-ctl.sh sync-revocations`) that deletes Prosody accounts, disconnects active sessions, and permanently tombstones `handles/{localpart}` as `status: "revoked"`. Scheduled every 10 minutes via `crontab`.
- [x] Least-privilege `firestore.rules` (`users/{uid}` owner-read-only, `handles/*` and `rate_limits/*` deny-all).
- [x] Isolated `/account/` portal with scoped Caddy CSP so Converse.js on `/` remains locked to `script-src 'self'`.
- [x] Single-use `sessionStorage` handoff for immediate sign-in right after claiming or rotating a password.
- [x] Production deployment on `xmpp.lat` with automatic Let's Encrypt HTTPS, verified end to end (signup → email → handle claim → Prosody account → XMPP SASL login).

## Bugs fixed during the production rollout

Kept here so they are not reintroduced.

- [x] **Prosody image tag.** `prosodyim/prosody:latest` does not exist (published tags: `trunk`, `13.0`, `0.12`, `0.11`). Pinned to `13.0` in `docker-compose.yml`.
- [x] **`cross_domain_websocket` is a no-op in Prosody 13.** It is only logged as deprecated and never enforced, which silently left WebSocket CORS unenforced. Replaced with `http_cors_override`.
- [x] **`plugin_paths` pointed at a non-existent directory**, so the custom `internal_provision` module was never loaded by Prosody 13.
- [x] **Firebase service account ownership.** `auth-bridge` runs as uid `1000` (`node`) while the host file was owned by the deploying user, so the container crash-looped with `EACCES`. The secret must be readable by uid `1000` and the container recreated afterwards.
- [x] **`xmpp-ctl.sh sync-revocations --dry-run` was ignored.** The branch shifted arguments twice, discarding `--dry-run`, so every scheduled run reported `dryRun:false` and would have **deleted live accounts**. Fixed and covered by the manual dry-run procedure.
- [x] **`www.<domain>` had no certificate**, causing a TLS handshake failure. Caddy now issues a certificate for the `www` variant and 308-redirects it to the canonical apex.
- [x] **Converse.js 14 was loaded as a classic script.** The 14.0.1 bundle is ESM only (`"type": "module"`, ends with `export{l as default}`, uses `import.meta`). Loading it with `<script src=...>` threw `Cannot use 'import.meta' outside a module` before it could assign `window.converse`, so the whole chat client was dead with the misleading message "Converse.js bundle not installed" — even though the bundle was present and served correctly. Fixed by loading it with `type="module"` and making `main.js` wait for `window.converse.initialize` instead of assuming an execution order it does not control.
- [x] **CSP blocked the OMEMO WebAssembly.** `script-src 'self'` does not permit WebAssembly instantiation, so the self-hosted `curve25519_compiled.wasm` failed and OMEMO could not initialise. Added `'wasm-unsafe-eval'`, which permits WebAssembly compilation only — not `eval()` of JavaScript — and the wasm file is served from this origin rather than a CDN.
- [x] **`/.well-known/host-meta` 404ed.** Prosody's altconnect module serves the XEP-0156 discovery document, but Caddy did not proxy `/.well-known/*`. Added the proxy.
- [x] **The advertised WebSocket URL was wrong.** It read `wss://<domain>:5281/xmpp-websocket` because `mod_http` falls back to a default `https_ports = 5281` when no external URL is set, and 5281 is not published. Set a host-level `http_external_url` so Prosody advertises the URL Caddy actually serves on 443.
- [x] **A malformed Caddy placeholder sent a broken Host header.** `{$XMPP_DOMAIN:{host}}` is not valid Caddy — it is parsed as the literal text `xmpp.lat}` and that value was sent upstream. The WebSocket route tolerated it (the VirtualHost is the default host), but altconnect needs the exact host, so discovery returned "Unknown host". Use `{$XMPP_DOMAIN}`.
- [x] **Documented test command was broken.** `web/bootstrap.js` uses ESM `export` but the repo had no root `package.json`, so Node treated `.js` as CommonJS and `node --test scripts/converse-config.test.mjs` failed on Node 18. Added a root `package.json` with `"type": "module"`.

## Planned / optional follow-ups

Ordered by value per unit of effort.

- [x] **Automated encrypted backups** — implemented in `scripts/backup.sh` and validated with a destructive restore drill (volume wiped to zero files, restored, md5sums matched exactly).
  - Daily cron installed: `17 3 * * * ... ./scripts/backup.sh backup >> logs/backup.log 2>&1`
  - Archives `prosody_data`, `caddy_data` and host `.env`/`secrets/`, encrypted with gpg AES256 from `~/.config/prosody-webchat/backup.passphrase`, verified after writing, pruned to the newest 14.
  - **Still open — the off-host copy.** A backup on the same disk does not survive disk failure. Nothing currently copies archives off the VPS. Pick one:
    ```bash
    # pull to a local machine (run from there)
    rsync -av bashrack:~/prosody-webchat/backups/ ~/prosody-backups/
    # or push from the VPS to object storage
    rclone copy ~/prosody-webchat/backups/ remote:prosody-backups/
    ```
  - **Still open — store the passphrase off-host.** `~/.config/prosody-webchat/backup.passphrase` exists only on the VPS. Without it every archive is permanently unreadable. Put a copy in a password manager.
  - **Still open — end-to-end off-host restore** — the restore drill passed locally, but nothing has been restored from a copy that lives off the VPS.
- [ ] **Dedicated upload origin** — move XEP-0363 file sharing from `https://<SITE_ADDRESS>/file_share/` to its own `https://upload.<domain>/` virtual host, so uploaded files are served from a separate origin (already sandboxed with `Content-Security-Policy: sandbox` and `Content-Disposition: attachment`, so this is defence-in-depth rather than a fix).
  *Note:* `upload.xmpp.lat` already resolves, but it is currently only an internal `Host:` header — nothing listens on 443 for it. Adding a real vhost means adding it to the Caddyfile and issuing a certificate for it.
- [x] **DMARC reporting enabled** — `_dmarc.xmpp.lat` (and `_dmarc.send.xmpp.lat`) now publish `p=none` with `rua=`/`ruf=` pointing at `dmarc@dmarc.report`, so aggregate and forensic reports are collected. Previously there was no reporting at all, which is why the policy could not safely be raised.
  - **Next: stage 2.** After ~2 weeks of reports showing every legitimate source passing DMARC, raise **both** records to `p=quarantine`, then `p=reject` a few weeks later. Keep the exact records in the operator's private deployment runbook.
  - Both senders were checked and both already pass DMARC, so `p=quarantine` is safe to apply sooner if wanted: Resend via `resend._domainkey.xmpp.lat` (DKIM), and Private Email webmail via the apex SPF `include:spf.privateemail.com`.
  - **Do not** point `rua=` at an `@xmpp.lat` address unless that mailbox has actually been created — reports to a non-existent mailbox are discarded silently.
- [ ] **Converse.js upgrade watch** — currently pinned to `14.0.1` (latest release; `14.0.0-beta.4` is the newest tag but a beta). Bump `CONVERSE_VERSION` **and** `CONVERSE_SHA512` in `scripts/fetch-converse.sh` together — the script verifies the checksum and refuses to install a mismatched tarball.
  ```bash
  # look up the new dist.integrity from the npm registry, then update both values
  npm view converse.js@<new-version> dist.integrity
  ./scripts/fetch-converse.sh
  ```
- [ ] **Voice/video calls** — deploy `coturn` (STUN/TURN) on the host and enable `mod_turn_external` (already present in the Prosody 13 image; verified). Requires a `coturn` service, UDP `3478`/`5349` open in `ufw`, and `turn_external` / `turn_external_secret` in `prosody.cfg.lua.template`. Native clients (Conversations, Dino) support Jingle; the browser client does not.
- [ ] **Per-device XMPP tokens (Option B)** — replace the single shared app-password with short-lived session tokens for Converse.js plus per-device revocable app-passwords for native apps, so rotating one browser does not disconnect mobile devices. Requires `mod_auth_http_async` or `mod_auth_oauthbearer` (both need additional community modules, not bundled in the image) and a change to `mod_internal_provision.lua`.
- [ ] **OMEMO end-to-end encryption** — bundle and integrity-verify a pinned `libsignal-protocol` build for browser-side OMEMO inside Converse.js. Native apps already ship OMEMO built in.

## Deferred to a later session

- [ ] **Voice/video calls (coturn)** — parked until UDP `3478`/`5349` are opened on the VPS. `mod_turn_external` is already present in the Prosody 13 image, so this is: install `coturn`, write `/etc/turnserver.conf` with a shared secret, open the two UDP ports, add `turn_external`/`turn_external_secret` to `server/prosody.cfg.lua.template`, and set `turn_credentials` in the native client. The browser client does not support Jingle, so this only benefits native apps (Conversations, Dino, Gajim).
- [ ] **DMARC stage 2/3** — see the DMARC entry above.
- [ ] **Dedicated upload origin follow-up** — the origin is live, but `upload.xmpp.lat` currently advertises its own hostname for downloads while the Caddy vhost is the only thing that resolves it. Consider a dedicated `PUBLIC_BASE_URL` for the file-share component so download URLs are unambiguous to native clients that do not follow redirects.

## Open items requiring manual console access

These need a human in a browser and cannot be automated from the VPS.

- [ ] **Firebase → Authentication → Settings → Authorized domains** — confirm `xmpp.lat` and `www.xmpp.lat` are present. Current value: `["localhost","xmpp-lat.firebaseapp.com","xmpp-lat.web.app","xmpp.lat","www.xmpp.lat"]`. *Already done — verify only.*
- [x] **Firebase → Authentication → Sign-in method → Google** — confirmed **enabled** via the Admin API (`defaultSupportedIdpConfigs/google.com`, `enabled: true`), with a Web OAuth client configured. Email/password is enabled too. *Still worth doing:* click **Continue with Google** once on `/account/` from a real Google account — the flow has never been exercised end to end, and a mismatch in the OAuth client's authorized redirect (`https://xmpp-lat.firebaseapp.com/__/auth/handler`) only surfaces at click time.
- [ ] **Resend dashboard** — confirm `xmpp.lat` shows as **Verified** and that the **send-only** key is scoped to `xmpp.lat` only. The full-access ("onboarding") key used during setup should be **revoked**. Sending was verified working from `no-reply@xmpp.lat`; sending from any other domain returns `403`.
- [ ] **Rotate the Google OAuth client secret** — querying `defaultSupportedIdpConfigs` returned the provider's `clientSecret` in plaintext. Rotate it at **Google Cloud Console → APIs & Services → Credentials**, then press **Save** on the Google provider in Firebase so the new value is stored. Deferred rather than urgent, but do it as part of a final hardening pass.
- [ ] **Cloudflare Turnstile** — confirm the widget's hostname covers `xmpp.lat` and `www.xmpp.lat`. Turnstile is currently **enabled** in production (`turnstileEnabled: true`), so a misconfigured widget will block all verification and reset emails.
- [ ] **Namecheap → Advanced DNS** — the deployment DNS records are live and verified in the operator's private deployment runbook. Optionally add `CAA` to restrict certificate issuance to the intended CAs.
- [ ] **First real signup** — the end-to-end flow was verified with a synthetic Firebase user. Do one real signup from a browser to confirm the Turnstile widget renders and the verification email arrives in a real inbox.
