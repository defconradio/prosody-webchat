# Repository instructions — prosody-webchat

Self-hosted [Prosody](https://prosody.im/) XMPP stack (Caddy → Prosody + `auth-bridge`) with a
pinned, self-hosted [Converse.js](https://conversejs.org/) `14.0.1` client on `/` and an isolated
Account Portal on `/account/`.

**Security is the hard requirement here, not a nice-to-have.** This repository provisions XMPP
credentials, verifies Firebase tokens, and forwards email. A change that weakens a control is
rejected even when the tests pass.

## Layout

| Path | What lives there |
|---|---|
| `web/` | Static client: `index.html` (chat), `account/` (signup portal), `bootstrap.js`, `main.js`, `config.js` |
| `auth-bridge/` | Stateless Node service: Firebase Auth + Firestore + Resend + Turnstile provisioning |
| `server/` | Caddy config, Prosody config template, `mod_internal_provision.lua` |
| `scripts/` | Ops scripts (`xmpp-ctl.sh`, `backup.sh`, `fetch-converse.sh`) **and** the GH-600 domain slices |
| `docs/` | Architecture, auth setup, GitHub Pages deploy, GH-600 domain guides |
| `.github/` | Instructions, agents, skills, hooks, workflows, ruleset |

## When you change anything that touches auth, crypto, or provisioning

1. Make the change.
2. Run the **full** local validation set (below). The auth bridge suite is the security net:
   ```bash
   node --check web/config.js web/bootstrap.js web/main.js web/account/account.js
   node --check auth-bridge/src/*.mjs
   node --test scripts/converse-config.test.mjs
   npm --prefix auth-bridge test
   ```
3. Never weaken a control to make a test pass. Fix the underlying issue.

## Security rules (non-negotiable)

- **Never commit secrets.** `.env`, `secrets/`, `*firebase-adminsdk*.json`, `server.scp` are
  gitignored. The only credential-shaped values allowed in the tree are the *public* Firebase Web
  SDK config in `web/config.js` (safe to expose client-side by design) and the Cloudflare
  Turnstile **site** key. `FIREBASE_SA_JSON`, `RESEND_API_KEY`, `PROSODY_ADMIN_TOKEN`,
  `TURNSTILE_SECRET_KEY` and the Resend onboarding key live only in `.env`/secrets.
- **Registration stays closed.** Prosody keeps `allow_registration = false` and Converse.js keeps
  `allow_registration: false`. Do not add an in-band registration path.
- **The admin token is compared in constant time.** `mod_internal_provision.lua` uses
  `util.hashes.equals`. Never replace it with `==`.
- **Passwords are shown exactly once.** `generateXmppPassword()` returns 24 random bytes encoded
  base64url. Never persist the plaintext; the bridge stores only what Prosody needs.
- **Plaintext passwords must never be logged** — not in `console.log`, not in an error message, not
  in a workflow artifact or job summary.
- **Email enumeration is a leak.** `sendReset` answers a generic `200` for unknown addresses.
  Keep it that way, including the response body.
- **Firestore is backend-only.** `handles/*` and `rate_limits/*` are `allow read, write: if false`
  in `firestore.rules`. Every write goes through the Admin SDK.
- **CSP stays scoped.** `/` keeps `script-src 'self' 'wasm-unsafe-eval'`; `/account/` alone may
  load Firebase/Google/Turnstile scripts. Do not widen the `/` policy to "fix" a console error.
- **Least privilege in containers.** `auth-bridge` runs `read_only`, `cap_drop: ALL`,
  `no-new-privileges`, and is not published to the host — only Caddy reaches it.

## Client rules

- **Converse.js 14 is ESM-only.** Load it with `<script type="module">` and let `main.js` wait for
  `window.converse.initialize` (`converseBundleReady()`); never assume a script execution order.
- **The WebSocket URL must be `wss://`** except on loopback. `validateWebSocketUrl()` enforces it —
  do not add a bypass for "just for testing" without the loopback guard.
- **The one-time handoff is single-use and short-lived.** `consumeOneTimeHandoff()` reads and
  removes the entry, and rejects it after 60 s. Keep that contract: the credential is cleared from
  `sessionStorage` as soon as it is read.
- **Config values are validated, not trusted.** `buildConverseOptions()` throws on a malformed
  domain, JID, or WebSocket URL. The UI turns that into the "Invalid client configuration" notice.

## Workflow / CI rules

- The required check contexts are **`quality-gate / quality-gate`** and
  **`analyze (javascript-typescript)`**
  (see `docs/ruleset.json`). The exact `name:` in the workflow YAML *is* the context string —
  renaming a job breaks the ruleset and blocks every PR.
- **Fix the reporting workflow; never edit or weaken the ruleset to clear a block.** If a check
  sits in "Expected — waiting for status", the workflow never reported — fix the workflow.
- Keep workflows at `permissions: contents: read` unless a job genuinely needs
  `security-events: write` (CodeQL) or `pull-requests: write` (PR comments).
- Never write a token, key, or PII into a report, artifact, or job summary.

## Do not

- Do not commit `.env`, `secrets/`, `*.scp`, `logs/`, or `backups/`.
- Do not add a `docker-compose` service that publishes an internal port to the host.
- Do not pin a dependency without a lockfile or an integrity check — `scripts/fetch-converse.sh`
  verifies a SHA-512 and must keep doing so.
- Do not remove the `web/vendor/converse/` fetch step's checksum verification to make a build pass.
- Do not disable a CodeQL alert or a failing test to go green; fix or validate it as a false
  positive first.

## Useful commands

```bash
# Syntax
node --check web/config.js web/bootstrap.js web/main.js web/account/account.js
node --check auth-bridge/src/*.mjs

# Tests
node --test scripts/converse-config.test.mjs   # client config + bundle regression
npm --prefix auth-bridge test                   # bridge unit tests (needs no network)

# GH-600 domain slices (zero dependencies, deterministic)
node --test scripts/session-state.test.mjs scripts/evaluation.test.mjs \
               scripts/orchestration.test.mjs scripts/guardrails.test.mjs

# Guardrail self-check
node scripts/enforce-guardrail.mjs --check-config .github/hooks/pre-tool-policy.json
```
