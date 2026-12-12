# Roadmap / TODO

## Completed (v1 self-service signup — Option A)

- [x] Closed Prosody in-band registration (`allow_registration = false`, `"register"` disabled).
- [x] Internal-only authenticated provisioning module (`server/modules/mod_internal_provision.lua`) bound to `xmpp_net` with constant-time Bearer token check.
- [x] Unused `/http-bind` (BOSH) and `/internal_provision/*` explicitly blocked (`404`) at Caddy.
- [x] Configurable MAM retention via `MAM_RETENTION` (including `off` to disable server-side archiving).
- [x] Stateless `auth-bridge` (`POST /send-verification`, `POST /send-reset`, `POST /claim-handle`, `POST /rotate-password`) with `verifyIdToken(idToken, true)`, transactional Firestore handle locking + rollback, persistent Firestore email cooldowns, generic `200` reset responses, and optional Cloudflare Turnstile verification.
- [x] Revocation/deletion sync script (`./scripts/xmpp-ctl.sh sync-revocations`) that deletes Prosody accounts, disconnects active sessions, and permanently tombstones `handles/{localpart}` as `status: "revoked"`.
- [x] Least-privilege `firestore.rules` (`users/{uid}` owner-read-only, `handles/*` and `rate_limits/*` deny-all).
- [x] Isolated `/account/` portal with scoped Caddy CSP so Converse.js on `/` remains locked to `script-src 'self'`.
- [x] Single-use `sessionStorage` handoff for immediate sign-in right after claiming or rotating a password.

## Planned / optional follow-ups

- [ ] **Per-device XMPP tokens (Option B):** Replace the single shared app-password with short-lived session tokens for Converse.js plus per-device revocable app-passwords for native apps (`mod_auth_http_async` / `mod_auth_oauthbearer`) so rotating one browser does not disconnect mobile devices.
- [ ] **OMEMO end-to-end encryption (optional):** Bundle and integrity-verify a pinned `libsignal-protocol` build for browser-side OMEMO inside Converse.js (native apps already ship it built in).
- [ ] **Dedicated upload origin (optional hardening):** Move XEP-0363 file sharing from `https://<SITE_ADDRESS>/file_share/` to its own `https://upload.<domain>/` virtual host in addition to the existing CSP `sandbox` + `attachment` headers.
- [ ] **Automated encrypted backups:** Schedule encrypted daily snapshots of `prosody_data` (which holds salted XMPP password hashes and chat data).
- [ ] **Converse.js upgrades:** Periodically bump `CONVERSE_VERSION` and `CONVERSE_SHA512` in `scripts/fetch-converse.sh` and re-run it before redeploying.
- [ ] **Voice/video calls (optional):** Deploy `coturn` (STUN/TURN) and enable Prosody's `mod_turn_external` for Jingle calls on native clients.
