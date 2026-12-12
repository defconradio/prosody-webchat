# Split Deployment: Static Web Client on GitHub Pages

Use this option if you want GitHub Pages to serve `web/` while your VPS runs only Prosody + Caddy for `wss://`.

1. On your **VPS**, add your GitHub Pages origin to `WEB_ORIGIN` in `.env` and restart Prosody:
   ```bash
   WEB_ORIGIN=https://chat.example.com,https://defconradio.github.io
   docker compose up -d
   ```
2. In **`web/config.js`**, set your VPS WebSocket URL:
   ```js
   window.XMPP_CONFIG = {
     defaultWsUrl: 'wss://chat.example.com/xmpp-websocket',
     defaultDomain: 'chat.example.com',
     defaultRoom: 'general@conference.chat.example.com',
   };
   ```
3. In GitHub, add `.github/workflows/pages.yml` and enable **Settings → Pages → Source: GitHub Actions**:

```yaml
name: Deploy static client to GitHub Pages

on:
  push:
    branches: [main]
    paths: ["web/**"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: web
      - id: deployment
        uses: actions/deploy-pages@v4
```
