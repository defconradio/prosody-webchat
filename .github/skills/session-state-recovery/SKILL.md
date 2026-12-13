---
name: session-state-recovery
description: Recovers, resumes, and validates Copilot session state, CLI logs, and durable handoff artifacts while detecting context drift.
---
# Session State Recovery (GH-600 Domain 3)

Use this playbook when a session must continue, when an agent seems to be working from stale
context, or when you need to prove *what a session knew and when*.

## 1. Locate state and logs (`~/.copilot/`)

- `~/.copilot/session-state/<id>/events.jsonl` — the session's own event stream.
- `~/.copilot/session-store.db` — indexed, queryable session database.
- `~/.copilot/logs/process-{timestamp}-{pid}.log` — one process log per run.
- `~/.copilot/agents/`, `~/.copilot/mcp-config.json`, `~/.copilot/settings.json` — user config.
- `COPILOT_HOME` relocates the config/state root; `COPILOT_CACHE_HOME` relocates cache.

## 2. Decide new vs. resumed

- **New:** `session.id=<id>` with `resume=false`.
- **Resumed:** `loaded ~/.copilot/session-state/<id>/events.jsonl` together with `resume=true`, or a
  `--resume` / `--continue` / `/resume` invocation. A stable id reused across runs means resume.
- If the wrong id was resumed, stop and restart with the intended session id.

## 3. Read the log checklist

1. Count unique session ids; note any id reused across runs.
2. Find the resume signal (`resume=true`, `--resume`, `--continue`, `/resume`).
3. Confirm the editor link (`ide=Visual Studio Code connected` / `/ide`).
4. Confirm MCP loading (`mcp loaded ... servers=[...]`) or an intentional disable
   (`--disable-builtin-mcps`, `--disable-mcp-server`).
5. Record the tools actually used (`read`, `search`, `edit`, `execute`).

## 4. Recover from context drift

Drift is when the session's assumptions no longer match reality. Recover in this order:

1. Re-read the files the session claims to have changed.
2. Check the current branch and commit SHA against the captured values — in this repo the default
   branch is `main`, so confirm *which* branch you are on before trusting a remembered convention.
3. Re-run validation:
   - `node --test scripts/converse-config.test.mjs`
   - `npm --prefix auth-bridge test`
   - `node --test scripts/session-state.test.mjs`
4. Reconcile with any checkpoint or PR comment left by a parallel agent.
5. If memory is stale, update instructions/memory — do not trust the stale value.

The same check as code: `detectContextDrift(captured, current)` in `scripts/session-state.mjs`
returns `{ driftDetected, reasons }`, and `.github/workflows/durable-state.yml` captures the
`branch`/`commit`/`session_id` snapshot every PR run re-reads.

## 5. Persist the handoff durably

Write the outcome where the next human or agent will look: the PR description (this repo's
template has a dedicated Risk Notes & Validation Evidence section), an issue comment, the workflow
artifact `durable-state-<run_id>`, or the job summary. Never store secrets there — and never the
`.env` values or a provisioned XMPP app-password.

## 6. Avoid the classic traps

- Memory is not secret storage.
- Session persistence is not the same as Copilot Memory.
- Durable artifacts beat hidden session context whenever a handoff crosses a boundary.
- Resumed in-memory tool state is not restored; re-establish it explicitly.
