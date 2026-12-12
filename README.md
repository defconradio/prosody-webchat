# prosody-webchat

Self-hosted [Prosody](https://prosody.im/) XMPP server behind Caddy (automatic HTTPS) paired with a pinned, self-hosted [Converse.js](https://conversejs.org/) static web client (`web/`) using XMPP over WebSocket (RFC 7395).

*(If you want the tiny zero-dependency custom starter client instead, it remains preserved in Git history at commit `4da8b03`.)*

## Single VPS vs. GitHub Pages split

- **Single VPS (recommended & default):** One `docker compose up -d` serves Converse.js from `web/` over HTTPS on `/` and proxies `/xmpp-websocket` and `/file_share/*` to Prosody on an internal Docker network. Same-origin, no CORS drift, automatic Let's Encrypt certificates.
- **GitHub Pages + VPS (supported):** Completely valid over `wss://` because Prosody enforces `cross_domain_websocket`. Note that browsers block plain `ws://` from HTTPS pages (and unencrypted logins over port 80 are unsafe), so your VPS still needs a domain and TLS on ports `80` + `443`. See [`docs/github-pages-deploy.md`](docs/github-pages-deploy.md).

## What's enabled

- **Web client:** Fullscreen **Converse.js `14.0.1`**, fetched and SHA-512 verified via `./scripts/fetch-converse.sh` into `web/vendor/converse/` (gitignored so the repo stays lightweight and free of rolling third-party CDN tags).
- **Prosody modules:** Message Archive Management (`mam` + `muc_mam`), multi-device Message Carbons (`carbons`), Stream Management (`smacks`), bookmarks, blocklist, PEP/avatars, vCard, WebSocket (`websocket`), MUC group chat (`muc`), and sandboxed HTTP File Share (`http_file_share`, capped at 10 MiB/file, 100 MiB/day, 7-day expiry).
- **Native clients:** Standard XMPP port `5222` (STARTTLS required) works simultaneously with **Conversations** (Android), **Monal** (iOS/macOS), **Dino**, and **Gajim** (desktop).

## Quick start (VPS)

Prerequisites: Docker with Compose plugin, `curl`, `tar`, `openssl` (or `python3`/`node` for SHA-512 check), a domain pointing (`A` / `AAAA`) to your VPS, and TCP ports `80` and `443` open (plus `5222` if native XMPP clients will connect).

```bash
git clone https://github.com/defconradio/prosody-webchat.git
cd prosody-webchat
./scripts/fetch-converse.sh
cp .env.example .env
# Edit .env with your domain, UPLOAD_DOMAIN, PUBLIC_BASE_URL, and admin JID
docker compose up -d
./scripts/xmpp-ctl.sh adduser admin@chat.example.com
```

Open `https://chat.example.com` and sign in.

If native mobile/desktop clients will connect over port `5222`, copy Caddy's certificate into Prosody:

```bash
./scripts/xmpp-ctl.sh sync-certs chat.example.com
```

## Optional: build Prosody from official source

Prosody keeps its core source code in Mercurial at [`https://hg.prosody.im/`](https://hg.prosody.im/) rather than a primary GitHub repository (the official Docker build scripts live at [`prosody/prosody-docker`](https://github.com/prosody/prosody-docker)). To compile Prosody from Mercurial source instead of pulling `prosodyim/prosody:latest`:

```bash
docker compose -f docker-compose.yml -f docker-compose.source.yml up -d --build
```

## Local testing (loopback only, no domain needed)

```bash
./scripts/fetch-converse.sh
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d
docker compose exec prosody prosodyctl adduser alice@localhost
```

Open `http://127.0.0.1:8080` and sign in as `alice@localhost`.

## Managing users & logs

```bash
./scripts/xmpp-ctl.sh adduser bob@chat.example.com
./scripts/xmpp-ctl.sh passwd bob@chat.example.com
./scripts/xmpp-ctl.sh deluser bob@chat.example.com
./scripts/xmpp-ctl.sh status
./scripts/xmpp-ctl.sh logs prosody
```

## Planned: self-service registration (Firebase / Supabase + Google OAuth + Resend)

Self-registration is intentionally disabled until backed by verified signup. See [`TODO.md`](TODO.md) for the full auth-bridge architecture covering Firebase Auth vs. Supabase Auth, Google OAuth, and Resend email verification.

## Checks & tests

```bash
node --check web/config.js web/bootstrap.js web/main.js
node --test scripts/converse-config.test.mjs
```

See [`docs/architecture.md`](docs/architecture.md) for diagrams, ports, and security defaults.
