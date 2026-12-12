# Split Deployment: Static Client on GitHub Pages

Use this option if you want GitHub Pages to serve `web/` (Converse.js) and `web/account/` (Account Portal) while your VPS runs Prosody, `auth-bridge`, and Caddy for TLS.

1. On your **VPS**, add your GitHub Pages origin to `WEB_ORIGIN` in `.env` (this updates both Prosody's `cross_domain_websocket` and `auth-bridge`'s CORS allowlist) and restart:
   ```bash
   WEB_ORIGIN=https://chat.example.com,https://defconradio.github.io
   docker compose up -d
   ```

2. Add your GitHub Pages host (e.g. `defconradio.github.io`) under **Firebase Console → Authentication → Settings → Authorized domains** and point `APP_BASE_URL` in `.env` to where `/account/` is hosted (e.g. `https://defconradio.github.io/prosody-webchat`).

3. In **`web/config.js`**, set both your VPS WebSocket URL and `authBridgeUrl` (plus your public `firebase` snippet and optional `turnstileSiteKey`):
   ```js
   window.XMPP_CONFIG = {
     defaultWsUrl: 'wss://chat.example.com/xmpp-websocket',
     authBridgeUrl: 'https://chat.example.com/auth',
     defaultDomain: 'chat.example.com',
     mucDomain: 'conference.chat.example.com',
     defaultRoom: 'general@conference.chat.example.com',
     lockDomain: true,
     theme: 'classic',
     turnstileSiteKey: '',
     firebase: {
       apiKey: '...',
       authDomain: 'your-project.firebaseapp.com',
       projectId: 'your-project',
       appId: '1:...:web:...',
     },
   };
   ```

4. In GitHub, add `.github/workflows/pages.yml` and enable **Settings → Pages → Source: GitHub Actions**. It fetches and SHA-512 verifies the pinned Converse.js bundle during deploy:

```yaml
name: Deploy Converse.js to GitHub Pages

on:
  push:
    branches: [main]
    paths: ["web/**", "scripts/fetch-converse.sh"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-progress: true

jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Fetch verified Converse.js bundle
        run: ./scripts/fetch-converse.sh
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: web
      - id: deployment
        uses: actions/deploy-pages@v4
```
