# Split Deployment: Converse.js on GitHub Pages

Use this option if you want GitHub Pages to host the static Converse.js bundle (`web/`) while your VPS runs only Prosody + Caddy for `wss://` and `/file_share/*`.

1. On your **VPS**, add your GitHub Pages origin to `WEB_ORIGIN` in `.env` and restart Prosody:
   ```bash
   WEB_ORIGIN=https://chat.example.com,https://defconradio.github.io
   docker compose up -d
   ```

2. In **`web/config.js`**, point Converse.js at your VPS WebSocket URL:
   ```js
   window.XMPP_CONFIG = {
     defaultWsUrl: 'wss://chat.example.com/xmpp-websocket',
     defaultDomain: 'chat.example.com',
     mucDomain: 'conference.chat.example.com',
     defaultRoom: 'general@conference.chat.example.com',
     lockDomain: true,
     theme: 'classic',
   };
   ```

3. In GitHub, add `.github/workflows/pages.yml` and enable **Settings → Pages → Source: GitHub Actions**. The workflow runs `./scripts/fetch-converse.sh` during the build step so the exact pinned, SHA-512 verified Converse.js release is published without committing vendor assets to Git:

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
