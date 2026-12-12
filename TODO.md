# Roadmap / TODO

## 1. Self-service user registration (Firebase or Supabase + Google OAuth + Resend)

Prosody and Converse.js **do not** natively connect to Firebase Auth, Supabase Auth, Google OAuth, or Resend. The clean, safe way to support self-signup is to add a small **auth bridge** service between your identity provider and Prosody while keeping XMPP in-band registration **disabled** (`allow_registration = false` in Prosody and Converse.js) so bots cannot bypass email verification on port `5222` or `/xmpp-websocket`.

```text
Browser
  ├─ 1. Sign up (email + password or Google OAuth) ──▶ Firebase Auth or Supabase Auth
  │        └─ verification email ────────────────────▶ Resend (SMTP or Auth Hook)
  ├─ 2. Send verified ID token / JWT ────────────────▶ Auth Bridge API (private Docker net)
  │        └─ verify JWT + email_verified === true
  │        └─ reserve unique JID localpart mapped to immutable provider uid/sub
  │        └─ provision account or mint short-lived XMPP login token ──▶ Prosody (internal)
  └─ 3. Connect chat session ────────────────────────▶ Converse.js ──WSS──▶ Caddy ──▶ Prosody
```

### Choose the identity provider & database
- [ ] Pick **Supabase** *or* **Firebase** for auth + user profiles (don't run both):
  - **Supabase (recommended if you want one SQL database):** Built-in Postgres, Auth, Google OAuth provider, and straightforward Resend integration via Custom SMTP or the Send Email Auth Hook. Prosody *can* optionally connect to PostgreSQL (`sql = { driver = "PostgreSQL" }`), though keeping Prosody's chat storage on local VPS storage (`internal` / SQLite / local Postgres) is usually faster and more resilient.
  - **Firebase:** Great Google OAuth & email-link/password UX via Firebase Auth plus Firestore for user profiles and username reservations. Note that **Prosody has no Firestore storage driver**, so Prosody continues storing roster/MAM/MUC data in its own `prosody_data` volume while Firebase manages identity and signup state.

### Configure Google OAuth & Resend email verification
- [ ] Register a Google OAuth 2.0 Web Client and add the callback URI for Firebase Auth or Supabase Auth.
- [ ] Verify your sending domain in **Resend** (SPF, DKIM, DMARC) and create a scoped send-only API key stored only in server environment variables (never in `web/`).
- [ ] Connect Resend to handle confirmation and password-reset emails (Supabase Custom SMTP / Auth Hook, or a Firebase server/Cloud Function using `generateEmailVerificationLink` + Resend API).

### Choose how verified users authenticate to Prosody
- [ ] Pick one Prosody bridge pattern:
  - **Option A — Provisioned XMPP credentials (simplest; web + native apps):** After signup and email verification (or Google OAuth), the user chooses a handle (`alice`), and the auth bridge calls Prosody's private internal admin API (`mod_http_admin_api` or `mod_admin_rest`, never exposed via Caddy) to create `alice@chat.example.com` with an XMPP password or app-password. Works identically in Converse.js, Conversations, Monal, Dino, and Gajim.
  - **Option B — Short-lived token login (true "Continue with Google" in Converse.js):** The bridge verifies the user's Firebase/Supabase ID token and issues a short-lived single-purpose XMPP session token validated by Prosody via `mod_auth_http_async`, `mod_auth_token`, or `mod_auth_oauthbearer`. Pass the result to Converse.js on initialization (`authentication: 'login'` + `credentials_url` or runtime credentials). Offer generated per-device app passwords for native XMPP clients.

### Auth bridge security checklist
- [ ] Keep `allow_registration = false` and `"register"` in `modules_disabled` on Prosody.
- [ ] Bind Prosody's admin/auth callback endpoints strictly to the internal `xmpp_net` bridge (never proxy them publicly in `server/Caddyfile`).
- [ ] Require `email_verified === true` on the server-verified JWT before creating any JID or issuing an XMPP token.
- [ ] Validate and normalize chosen usernames (e.g., lowercase `^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$`) and block reserved names (`admin`, `root`, `support`, `postmaster`, `hostmaster`, `abuse`).
- [ ] Store a permanent 1:1 mapping from the provider's immutable `uid`/`sub` to the XMPP bare JID so changing an email address never takes over another user's JID.
- [ ] Add rate limiting (and optionally Cloudflare Turnstile / CAPTCHA) on signup and resend-verification endpoints to protect your Resend quota.
- [ ] Add account suspension / deletion sync so disabling a user in Firebase/Supabase also revokes their Prosody account and kicks active sessions.

---

## 2. Chat & operations follow-ups

- [ ] **OMEMO end-to-end encryption (optional):** Bundle and integrity-verify a pinned `libsignal-protocol` build if you want browser-side OMEMO inside Converse.js (native apps already ship it built in).
- [ ] **Dedicated upload origin (optional hardening):** Move XEP-0363 file sharing from `https://<SITE_ADDRESS>/file_share/` to its own `https://upload.<domain>/` virtual host for full origin isolation in addition to the existing CSP `sandbox` headers.
- [ ] **Backups:** Schedule encrypted daily snapshots of the `prosody_data` volume (and auth database if self-hosted).
- [ ] **Upgrade cadence:** Periodically bump `CONVERSE_VERSION` and `CONVERSE_SHA512` in `scripts/fetch-converse.sh` and re-run it before redeploying.
- [ ] **Voice/video calls (optional):** Deploy `coturn` (STUN/TURN) and enable Prosody's `mod_turn_external` if you later add Jingle calls on native clients.
