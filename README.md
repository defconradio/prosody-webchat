# prosody-webchat

Self-hosted [Prosody](https://prosody.im/) XMPP server behind Caddy (automatic HTTPS), paired with:
- A pinned, self-hosted **[Converse.js](https://conversejs.org/) `14.0.1`** web client on `/`
- A stateless **`auth-bridge`** service (`/auth/*`) and isolated **Account Portal** (`/account/`) for community self-signup using **Firebase Auth** (Email/Password + Google Sign-In), **Firestore** (`uid ↔ handle` uniqueness + revocation tombstones), and **Resend** (verification & password reset emails)

*(Earlier minimal snapshots stay in Git history: zero-dependency custom starter client at `4da8b03`, and manual-CLI-only Converse.js at `22ca442`.)*

## GH-600 Domain Status

Agentic-development structure per **GH-600: Developing in Agentic AI Systems** — see the
[study guide](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74).

| Domain | Status | Repository evidence |
|---|---|---|
| **Domain 1: Prepare Agent Architecture and SDLC Processes** | ✅ Implemented | [Copilot instructions](.github/copilot-instructions.md), [PR template](.github/pull_request_template.md), [Plan artifact](docs/plans/gh-600-domains-plan.md), [Domain 1 guide](docs/GH-600-Domain-1-SDLC-Guide.md) |
| **Domain 2: Implement Tool Use and Environment Interaction** | ✅ Implemented | [Auth reviewer agent](.github/agents/auth-reviewer.agent.md), [Repo auditor agent](.github/agents/repo-auditor.agent.md), [Orchestrator agent](.github/agents/coordination-orchestrator.agent.md), [Cloud-agent setup](.github/workflows/copilot-setup-steps.yml), [MCP config](.github/mcp.json), [Dependabot](.github/dependabot.yml), [Domain 2 guide](docs/GH-600-Domain-2-Tools-Environment-Guide.md) |
| **Domain 3: Manage Memory, State, and Execution** | ✅ Implemented | [State instructions](.github/instructions/state-persistence.instructions.md), [Session recovery skill](.github/skills/session-state-recovery/SKILL.md), [Durable handoff workflow](.github/workflows/durable-state.yml), [Session state slice](scripts/session-state.mjs), [SDK examples](docs/examples/sdk-session-persistence.md), [Domain 3 guide](docs/GH-600-Domain-3-Memory-State-Guide.md) |
| **Domain 4: Evaluation, Error Analysis, and Tuning** | ✅ Implemented | [Evaluate action](.github/actions/evaluate/action.yml), [Quality gate workflow](.github/workflows/quality-gate.yml), [Evaluation workflow](.github/workflows/evaluation.yml), [CodeQL workflow](.github/workflows/codeql.yml), [Evaluation instructions](.github/instructions/evaluation-tuning.instructions.md), [Root-cause triage skill](.github/skills/root-cause-triage/SKILL.md), [Evaluation slice](scripts/evaluation.mjs), [Domain 4 guide](docs/GH-600-Domain-4-Evaluation-Guide.md) |
| **Domain 5: Orchestrate Multi-Agent Coordination** | ✅ Implemented | [Orchestration workflow](.github/workflows/orchestration.yml), [Orchestrator agent](.github/agents/coordination-orchestrator.agent.md), [Coordination instructions](.github/instructions/multi-agent-coordination.instructions.md), [Handoff skill](.github/skills/multi-agent-handoff/SKILL.md), [Coordination slice](scripts/orchestration.mjs), [Consolidation CLI](scripts/orchestrate.mjs), [Domain 5 guide](docs/GH-600-Domain-5-Multi-Agent-Guide.md) |
| **Domain 6: Implement Guardrails and Accountability** | ✅ Implemented | [Ruleset](docs/ruleset.json) (2 required checks, 1 approval, strict, maintainer/collaborator bypass), [Hook policy](.github/hooks/pre-tool-policy.json), [Push guardrail](.github/hooks/scripts/pre-tool-policy.sh), [Activity observer](.github/hooks/scripts/post-tool-observe.sh), [Guardrails instructions](.github/instructions/guardrails-accountability.instructions.md), [Recovery skill](.github/skills/stalled-agent-recovery/SKILL.md), [Guardrails slice](scripts/guardrails.mjs), [Control inventory](docs/ruleset.md), [Domain 6 guide](docs/GH-600-Domain-6-Guardrails-Accountability-Guide.md) |

### CI triggers

[Agent Orchestration](.github/workflows/orchestration.yml) and
[Durable State Handoff](.github/workflows/durable-state.yml) run automatically
on pull requests to `main`. To run either on a branch without opening a PR,
select it under **Actions → Run workflow**. This web client and server stack
have no iOS build or macOS runner.

### Required checks

The branch ruleset on `main` requires two contexts:

| Check | What it does |
|---|---|
| `quality-gate / quality-gate` | Syntax-checks the web client, Account Portal, auth-bridge, accessibility, and GH-600 scripts; runs the client configuration, i18n, and static accessibility tests, the auth-bridge suite, and the four GH-600 domain slices |
| `analyze (javascript-typescript)` | CodeQL `javascript-typescript` analysis |

These exact context names are required for pull requests targeting `main`. If a check shows
"Expected — waiting for status", verify that its workflow ran and reported the matching name; do
not change the ruleset to work around a missing check.

Rulesets and how to inspect them: [`docs/ruleset.md`](docs/ruleset.md),
[`docs/ruleset-ui.md`](docs/ruleset-ui.md), [`docs/ruleset-api.md`](docs/ruleset-api.md).

## Single VPS vs. GitHub Pages split

- **Single VPS (recommended & default):** `docker compose up -d --build` serves Converse.js on `/`, the Account Portal on `/account/`, and proxies `/xmpp-websocket`, `/file_share/*`, and `/auth/*` over HTTPS with automatic Let's Encrypt certs.
- **GitHub Pages + VPS (supported):** Valid over `wss://` and `https://` using explicit origin allowlists (`WEB_ORIGIN`). Your VPS still needs a domain and ports `80` + `443` for TLS. See [`docs/github-pages-deploy.md`](docs/github-pages-deploy.md).

## Key capabilities

- **Self-service signup without open XMPP registration:** Prosody keeps `allow_registration = false` and `"register"` disabled. Verified users claim one permanent handle (`3–32` chars, reserved names blocked) via a Firestore transaction and receive a one-time 24-byte random XMPP app-password (works in Converse.js and native apps like **Conversations**, **Monal**, **Dino**, and **Gajim**).
- **Scoped security headers:** Converse.js on `/` runs with strictly self-hosted scripts (`script-src 'self'`). Firebase Auth, Google Sign-In, and optional Cloudflare Turnstile SDK scripts are isolated to `/account/`. Unused `/http-bind` (BOSH) and internal `/internal_provision/*` return `404` at Caddy.
- **Bot & abuse controls:** Persistent Firestore cooldowns for verification and reset emails (survive restarts), generic `200` on password reset to avoid email enumeration, per-IP sliding-window limits, `verifyIdToken(idToken, true)` revocation checking, and built-in Cloudflare Turnstile support.
- **Revocation sync:** `./scripts/xmpp-ctl.sh sync-revocations` removes disabled/deleted Firebase users from Prosody, disconnects active sessions, and tombstones their handle as `status: "revoked"` permanently.
- **Privacy-first chat retention:** `MAM_RETENTION` defaults to `off`, so Prosody does not retain message archives. Set an explicit duration only if server-side history is intentionally required.

## Quick start (VPS)

Use [`.env.example`](.env.example), [`docker-compose.yml`](docker-compose.yml), and the
operator's private deployment runbook for Firebase, Google OAuth, Firestore,
Resend SPF/DKIM/DMARC, Turnstile, and DNS setup.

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

To preview only the static web client:

```bash
python3 scripts/serve.py
# Optional: python3 scripts/serve.py 8080
# LAN access: python3 scripts/serve.py --host 0.0.0.0
```

Then open `http://127.0.0.1:8099` (or the selected port). This server binds only to loopback.

The web client also adds two local MUC tools:

- **Channel directory** in the group-chat menu discovers public rooms from the configured Prosody MUC service.
- **Request voice** appears when a visitor joins a moderated room; moderators receive an approval action using XEP-0045 data forms.

To exercise the full local stack:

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
node --check auth-bridge/src/*.mjs
node --test scripts/converse-config.test.mjs scripts/i18n.test.mjs scripts/a11y-static.test.mjs
npm --prefix auth-bridge test

# GH-600 domain slices (zero dependencies, deterministic)
node --test scripts/session-state.test.mjs scripts/evaluation.test.mjs \
               scripts/orchestration.test.mjs scripts/guardrails.test.mjs
```

CI also syntax-checks the client, bridge, accessibility, and GH-600 scripts. These test commands run
in the required `quality-gate / quality-gate` check
([`.github/workflows/evaluation.yml`](.github/workflows/evaluation.yml)); CodeQL runs as
`analyze (javascript-typescript)` ([`.github/workflows/codeql.yml`](.github/workflows/codeql.yml)).

See [`docs/architecture.md`](docs/architecture.md) and [`TODO.md`](TODO.md) for
public architecture and project status.
