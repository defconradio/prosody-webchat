# prosody-webchat

Self-hosted [Prosody](https://prosody.im/) XMPP server behind Caddy (automatic HTTPS), paired with:
- A pinned, self-hosted **[Converse.js](https://conversejs.org/) `14.0.1`** web client on `/`
- A stateless **`auth-bridge`** service (`/auth/*`) and isolated **Account Portal** (`/account/`) for community self-signup using **Firebase Auth** (Email/Password + Google Sign-In), **Firestore** (`uid ↔ handle` uniqueness + revocation tombstones), and **Resend** (verification & password reset emails)

*(Earlier minimal snapshots stay in Git history: zero-dependency custom starter client at `4da8b03`, and manual-CLI-only Converse.js at `22ca442`.)*

## Single VPS vs. GitHub Pages split

- **Single VPS (recommended & default):** `docker compose up -d --build` serves Converse.js on `/`, the Account Portal on `/account/`, and proxies `/xmpp-websocket`, `/file_share/*`, and `/auth/*` over HTTPS with automatic Let's Encrypt certs.
- **GitHub Pages + VPS (supported):** Valid over `wss://` and `https://` using explicit origin allowlists (`WEB_ORIGIN`). Your VPS still needs a domain and ports `80` + `443` for TLS. See [`docs/github-pages-deploy.md`](docs/github-pages-deploy.md).

## Key capabilities

- **Self-service signup without open XMPP registration:** Prosody keeps `allow_registration = false` and `"register"` disabled. Verified users claim one permanent handle (`3–32` chars, reserved names blocked) via a Firestore transaction and receive a one-time 24-byte random XMPP app-password (works in Converse.js and native apps like **Conversations**, **Monal**, **Dino**, and **Gajim**).
- **Scoped security headers:** Converse.js on `/` runs with strictly self-hosted scripts (`script-src 'self'`). Firebase Auth, Google Sign-In, and optional Cloudflare Turnstile SDK scripts are isolated to `/account/`. Unused `/http-bind` (BOSH) and internal `/internal_provision/*` return `404` at Caddy.
- **Bot & abuse controls:** Persistent Firestore cooldowns for verification and reset emails (survive restarts), generic `200` on password reset to avoid email enumeration, per-IP sliding-window limits, `verifyIdToken(idToken, true)` revocation checking, and built-in Cloudflare Turnstile support.
- **Revocation sync:** `./scripts/xmpp-ctl.sh sync-revocations` removes disabled/deleted Firebase users from Prosody, disconnects active sessions, and tombstones their handle as `status: "revoked"` permanently.
- **Configurable chat retention:** Set `MAM_RETENTION` in `.env` (default `1w`, or `off` to disable server-side archiving).

## Quick start (VPS)

See [`docs/auth-setup.md`](docs/auth-setup.md) for the exact Firebase, Google OAuth callback URI, Firestore rules, Resend SPF/DKIM/DMARC, and Turnstile steps.

```bash
git clone https://github.com/defconradio/prosody-webchat.git
cd prosody-webchat
./scripts/fetch-converse.sh
cp .env.example .env
# Place Firebase service account key at ./secrets/firebase-sa.json (chmod 600)
# Edit .env and add your public Firebase web snippet in web/config.js
docker compose up -d --build
./scripts/xmpp-ctl.sh adduser admin@chat.example.com
```

If native clients connect over port `5222`, copy Caddy's certificate into Prosody:

```bash
./scripts/xmpp-ctl.sh sync-certs chat.example.com
```

## Local testing (loopback only, no Firebase needed)

```bash
./scripts/fetch-converse.sh
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d
docker compose exec prosody prosodyctl adduser alice@localhost
```

Open `http://127.0.0.1:8080` and sign in as `alice@localhost`. Add `--profile auth` if you also want to start `auth-bridge` locally.

## Optional: build Prosody from official source

Prosody hosts its core source in Mercurial at [`https://hg.prosody.im/`](https://hg.prosody.im/). To build from source instead of `prosodyim/prosody:latest`:

```bash
docker compose -f docker-compose.yml -f docker-compose.source.yml up -d --build
```

## Operations commands

```bash
./scripts/xmpp-ctl.sh adduser bob@chat.example.com
./scripts/xmpp-ctl.sh passwd bob@chat.example.com
./scripts/xmpp-ctl.sh deluser bob@chat.example.com
./scripts/xmpp-ctl.sh sync-revocations --dry-run
./scripts/xmpp-ctl.sh sync-revocations
./scripts/xmpp-ctl.sh status
./scripts/xmpp-ctl.sh logs auth-bridge
```

## Tests

```bash
node --check web/config.js web/bootstrap.js web/main.js web/account/account.js
node --test scripts/converse-config.test.mjs
npm --prefix auth-bridge test
```

See [`docs/architecture.md`](docs/architecture.md), [`docs/auth-setup.md`](docs/auth-setup.md), and [`TODO.md`](TODO.md) for more details.
