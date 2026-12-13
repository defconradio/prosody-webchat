# Plan: GH-600 Domains 1–6 for prosody-webchat

## Goal
Give `defconradio/prosody-webchat` the same GH-600 evidence structure as
`defconradio/defconradio.github.io` and `defconradio/apagar-org`, adapted to a Node/Prosody stack
instead of a static site.

## Findings
- The repository had **no `.github/` directory at all**: no instructions, no agents, no skills, no
  hooks, no workflows, no ruleset. Every domain was unimplemented.
- `defconradio.github.io` already carries a full Domain 1–6 implementation whose *executable slices*
  live in a **top-level `scripts/`** folder (not inside `.github/`), with `.github/hooks/scripts/`
  holding only thin shell wrappers that delegate to `scripts/`. `apagar-org` follows the same shape
  (`scripts/pre_tool_policy.py` + `.github/hooks/scripts/pre-tool-policy.sh`).
- The two reference repos differ in one important way for this stack: the required check is
  **not** `axe-core`. This repository has no static site to scan; the meaningful gates are the
  **auth-bridge unit suite**, the **client regression suite**, and **CodeQL**.
- `auth-bridge` had **no lockfile**, so `npm install` was non-reproducible and Dependabot's npm
  ecosystem could not run.

## Scope
**Files to create:** `.github/**` (instructions, agents, skills, hooks, workflows, actions, MCP
config, dependabot), `docs/GH-600-Domain-*-Guide.md`, `docs/ruleset*.{json,md}`, `docs/examples/`,
`docs/plans/`, and the domain slices in `scripts/`.

**Files to modify:** `README.md` (domain status table), `package.json` (test script),
`.gitignore` (`temp/`), `auth-bridge/Dockerfile` (`npm ci`), `auth-bridge/package-lock.json` (new).

**Forbidden:** `web/**` (no client-visible change in this task), `auth-bridge/src/**` (no behaviour
change), `server/**`, `docker-compose*.yml`, `firestore.rules`, `.env`, `secrets/`.

## Steps
1. Create branch `feat/gh-600-domains` off `main`.
2. Copy the generic domain slices from the reference repo into `scripts/` and adapt the ownership
   profiles to this repository's real paths.
3. Add `.github/` assets: repository instructions, path-scoped instructions (4 domains), three
   least-privilege agents, four skills, hook config + shell wrappers, the reusable quality-gate
   workflow, the composite evaluate action, the evaluation/codeql/durable-state/orchestration
   workflows, `copilot-setup-steps.yml`, `.github/mcp.json`, and Dependabot.
4. Write the six domain guides + the ruleset inventory/API/UI docs + the SDK example.
5. Generate `auth-bridge/package-lock.json` and switch the Dockerfile to `npm ci`.
6. Update `README.md` with the domain status table and badges.

## Domain adaptations (and why they differ from the reference)

| Reference (`defconradio.github.io`) | Here | Reason |
|---|---|---|
| Required check `axe-core` | `quality-gate / quality-gate` | No static site to scan; the bridge + client suites are the gate |
| Required check `quality-gate / quality-gate` | `analyze (javascript-typescript)` | This is a server-side app with credential handling — CodeQL is the meaningful second gate |
| `a11y-reviewer.agent.md` | `auth-reviewer.agent.md` | The risk surface is credential handling, not markup |
| `index.html`, `walk/**` ownership | `web/**`, `auth-bridge/src/**` | This repository's client + bridge are the reviewed surface |
| Node 20 in CI | Node 22 | `auth-bridge` declares `engines.node >= 22` and the Dockerfile is `node:22-alpine` |
| No lockfile | `auth-bridge/package-lock.json` + `npm ci` | Reproducible builds; enables the npm Dependabot ecosystem |

## Validation criteria
- `node --check` passes over every JS file in `web/` and `auth-bridge/src/`.
- `node --test scripts/converse-config.test.mjs` passes (8 tests).
- `npm --prefix auth-bridge test` passes (10 tests).
- `node --test scripts/session-state.test.mjs scripts/evaluation.test.mjs scripts/orchestration.test.mjs scripts/guardrails.test.mjs` passes.
- `findOwnershipConflicts()` returns `[]`.
- `node scripts/enforce-guardrail.mjs --check-config .github/hooks/pre-tool-policy.json` reports OK.
- Every workflow/action YAML parses with `yaml.safe_load`.
- `docs/ruleset.json` is valid JSON and references only contexts that real jobs report.
- `npm ci` succeeds from the committed lockfile.
- No secret from `.env` appears in any committed file.
