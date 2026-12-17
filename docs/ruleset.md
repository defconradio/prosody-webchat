# Guardrail Control Inventory & Platform Checklist (GH-600 Domain 6)

The enforcing layer lives partly in this repository ([`ruleset.json`](./ruleset.json)) and partly in
GitHub repository/organization settings. This file is the inventory: what each control does, where it
actually lives, how to verify it, and what this repository's hook layer adds on top.

---

## 1. In-repository controls (committed, verifiable)

| Control | File | Type | Status |
|---|---|---|---|
| Required checks `quality-gate / quality-gate` + `analyze (javascript-typescript)` | [`ruleset.json`](./ruleset.json) | preventive | ✅ applied to `main` |
| 1 approving review, stale dismissal, last-push approval, thread resolution | [`ruleset.json`](./ruleset.json) | preventive | ✅ applied |
| Bypass granted to Repository **admin** (`actor_id: 5`), **maintain** (`2`), **write** (`4`) roles | [`ruleset.json`](./ruleset.json) | preventive | ✅ applied |
| Deletion / non-fast-forward protection | [`ruleset.json`](./ruleset.json) | preventive | ✅ applied |
| Repo-wide agent instructions | [`../.github/copilot-instructions.md`](../.github/copilot-instructions.md) | guidance | ✅ |
| Path-scoped instructions (4 domains) | [`../.github/instructions/*.instructions.md`](../.github/instructions/) | guidance | ✅ |
| Least-privilege agent tool lists | [`../.github/agents/*.agent.md`](../.github/agents/) | preventive | ✅ (`read`/`search` reviewers, `execute` verifier only) |
| `preToolUse` push guardrail | [`../.github/hooks/pre-tool-policy.json`](../.github/hooks/pre-tool-policy.json) | preventive | ✅ deny protected-ref / unprovable refspec |
| `postToolUse` activity audit line | same config + [`post-tool-observe.sh`](../.github/hooks/scripts/post-tool-observe.sh) | detective | ✅ CI summary / `temp/agent-audit.log` |
| Quality gate (syntax + client configuration/i18n/accessibility tests + bridge suite + 4 domain slices) | [`../.github/workflows/evaluation.yml`](../.github/workflows/evaluation.yml) | detective | ✅ required check |
| CodeQL (`javascript-typescript`) | [`../.github/workflows/codeql.yml`](../.github/workflows/codeql.yml) | detective | ✅ required check |
| Dependency review (Dependabot, `github-actions` + `npm`) | [`../.github/dependabot.yml`](../.github/dependabot.yml) | detective | ✅ weekly |
| Coordination conflict prevention | [`../.github/workflows/orchestration.yml`](../.github/workflows/orchestration.yml) | preventive | ✅ disjoint ownership + concurrency |

**Policy engine (executable):** [`../scripts/guardrails.mjs`](../scripts/guardrails.mjs) —
`validateHookConfig()`, `matchesMatcher()`, `evaluatePreToolUse()`, `selectControl()`; tests in
[`../scripts/guardrails.test.mjs`](../scripts/guardrails.test.mjs).

---

## 2. Stack-specific preventive controls (not GitHub settings)

These are the controls that protect credentials in *this* repository. They are enforced by the code
and the container configuration, not by a ruleset.

| Control | Where | Verify by | Type |
|---|---|---|---|
| Registration closed on both sides | `server/prosody.cfg.lua.template` (`allow_registration = false`) + `web/bootstrap.js` (`allow_registration: false`) | grep both files | preventive |
| Constant-time admin-token comparison | `server/modules/mod_internal_provision.lua` (`util.hashes.equals`) | read the module | preventive |
| Internal services not published to the host | `docker-compose.yml` — only Caddy (`80`/`443`) and Prosody (`5222`) are published | `docker compose config` | preventive |
| `auth-bridge` container hardening | `docker-compose.yml` — `read_only`, `cap_drop: ALL`, `no-new-privileges`, tmpfs `/tmp` | read the compose file | preventive |
| Firestore backend-only collections | `firestore.rules` — `handles/*` and `rate_limits/*` deny-all | read the rules | preventive |
| Scoped CSP (chat vs. account portal) | `server/Caddyfile` — two distinct `Content-Security-Policy` headers | read the Caddyfile | preventive |
| Password shown exactly once | `auth-bridge/src/validation.mjs` (`generateXmppPassword`) + `service.mjs` | `npm --prefix auth-bridge test` | preventive |
| Generic reset response (no enumeration) | `auth-bridge/src/service.mjs` (`GENERIC_RESET_MESSAGE`) | `npm --prefix auth-bridge test` | preventive |
| One-time handoff consumed + expired | `web/bootstrap.js` (`consumeOneTimeHandoff`) | `node --test scripts/converse-config.test.mjs` | preventive |
| `wss://` enforced outside loopback | `web/bootstrap.js` (`validateWebSocketUrl`) | `node --test scripts/converse-config.test.mjs` | preventive |
| Pinned + checksum-verified Converse.js | `scripts/fetch-converse.sh` (`CONVERSE_SHA512`) | read the script | preventive |
| Secrets excluded from version control | `.gitignore` (`.env`, `secrets/`, `*firebase-adminsdk*.json`, `*.scp`) | `git check-ignore` | preventive |

---

## 3. Platform-side controls (settings — verify, don't simulate)

These cannot be committed to a repository. Check them in GitHub settings; mark the verification date
when done.

| Control | Where | Verify by | Type |
|---|---|---|---|
| Secret scanning + **push protection** | Settings → Code security and analysis | push a canary token in a throwaway branch; GitHub blocks the push | detective + preventive |
| Dependency graph / Dependabot alerts | Settings → Code security and analysis | alert appears on a known-vulnerable dep | detective |
| **Environment required reviewers** (deploy approval) | Settings → Environments → `<env>` → Required reviewers | a deploy job pauses awaiting approval | preventive |
| **Approve and run workflows** (first-time workflow approval) | Settings → Actions → General | new workflow waits for approval after a fork/first push | preventive (accountability) |
| Fork PR workflow approval setting | same page | PRs from forks do not auto-run untrusted workflows | preventive |
| Actions **read-only** default `GITHUB_TOKEN` | Settings → Actions → General → Workflow permissions | default is "Read repository contents and packages permissions" | preventive |
| Audit log (org/enterprise): `artifact.destroy`, `git.push`, `git.ref_create` | Org → Settings → Audit log | event query returns the deletion actor | detective |
| Copilot session view / `@copilot` recovery | PR "View session" link | see the stalled-agent-recovery skill | corrective |
| MCP server registry / egress allowlist | Org Copilot policy / firewall | only allow-listed servers reachable | preventive |

### Suggested verification one-liners (admin token required)

```bash
# Effective ruleset on main (expect both required contexts, bypass limited to admin/maintain/write)
curl -sS -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat/rulesets \
  | python3 -m json.tool

# Secret-scanning + push protection status
curl -sS -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat \
  | python3 -c "import json,sys; r=json.load(sys.stdin); print('secret_scanning:', r['security_and_analysis']['secret_scanning']['status'], '| push_protection:', r['security_and_analysis']['secret_scanning_push_protection']['status'])"
```

---

## 4. Known trap from the reference repository's history

A required status check that never appears means **the workflow failed before it started**, not that
the ruleset is wrong. In `defconradio.github.io` the Evaluation Gate died at startup
(`pull-requests: write` not granted by the caller), so `quality-gate / quality-gate` sat in
"Expected — waiting" and blocked every merge. The fix was one permission line in the workflow — see
the comment block in [`../.github/workflows/evaluation.yml`](../.github/workflows/evaluation.yml).
**Fix the reporting workflow; never edit or weaken the ruleset to clear the block.**

---

## 5. What must never happen

- Bypass for a role below write (read/triage), or the `write`/`maintain`/`admin` bypass entries in `bypass_actors` replaced by agent/bot apps, or a required context (`quality-gate / quality-gate`, `analyze (javascript-typescript)`) removed to unblock a PR.
- A scanner (CodeQL) disabled or globally suppressed to go green.
- Tokens, keys, or PII written into hooks, reports, artifacts, or job summaries.
- A blocked review thread resolved without the actual fix, or a force-merge to "keep moving".
