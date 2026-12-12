# prosody-webchat

Self-hosted [Prosody](https://prosody.im/) XMPP server behind Caddy (automatic HTTPS) paired with a zero-build static web client (`web/`) using XMPP over WebSocket (RFC 7395).

## Single VPS vs. GitHub Pages split

- **Single VPS (recommended & default):** One `docker compose up -d` serves the static `web/` UI over HTTPS on `/` and proxies `/xmpp-websocket` to Prosody on an internal Docker network. Same-origin, no CORS drift, automatic Let's Encrypt certificates.
- **GitHub Pages + VPS (supported):** Completely valid over `wss://`, because Prosody checks `cross_domain_websocket`. Note that browsers block plain `ws://` from HTTPS pages (and unencrypted logins over port 80 are unsafe), so your VPS still needs a domain and TLS on ports `80` + `443`. See [`docs/github-pages-deploy.md`](docs/github-pages-deploy.md).

## Quick start (VPS)

Prerequisites: Docker with Compose plugin, a domain pointing (`A` / `AAAA`) to your VPS, and TCP ports `80` and `443` open (plus `5222` if native XMPP clients will connect).

```bash
git clone https://github.com/defconradio/prosody-webchat.git
cd prosody-webchat
cp .env.example .env
# Edit .env with your domain and admin JID

docker compose up -d
./scripts/xmpp-ctl.sh adduser admin@chat.example.com
```

Open `https://chat.example.com` and sign in.

If you also use native mobile/desktop clients (Conversations, Dino, Gajim) over port `5222`, copy Caddy's certificate into Prosody:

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

## Tests

```bash
node --check web/config.js web/xmpp.js web/app.js
node --test scripts/xmpp-client.test.mjs
```

See [`docs/architecture.md`](docs/architecture.md) for diagrams, ports, and security defaults.
