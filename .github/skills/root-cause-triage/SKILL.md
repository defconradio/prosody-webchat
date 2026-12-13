---
name: root-cause-triage
description: Triages CI/agent failures using GH-600 Domain 4 signals, root-cause table, and tuning precedence, then records durable evidence.
---
# Root-Cause Triage (GH-600 Domain 4)

Use this playbook when the client suite, the auth-bridge suite, a workflow, or an agent run fails
and you need the *cause*, the *lever* to tune, and *evidence* a reviewer can inspect.

## 1. Gather signals first
Collect proof before theorizing:

- **Unit tests:** `node --test scripts/converse-config.test.mjs` and `npm --prefix auth-bridge test`
- **Syntax / static checks:** `node --check web/*.js web/account/*.js` and
  `node --check auth-bridge/src/*.mjs`
- **Code / secret scanning:** `.github/workflows/codeql.yml` and GitHub secret scanning
- **Dependency review:** `.github/dependabot.yml` (`github-actions` + `npm`)
- **Workflow logs & artifacts:** Actions run logs and the `evaluation-report` artifact
- **Session logs:** `~/.copilot/` logs (see `session-state-recovery` skill)
- **PR review & audit logs:** PR threads and `docs/ruleset.json`

## 2. Match the symptom to a cause
Use the Domain 4 root-cause table (`diagnoseRootCause()` in `scripts/evaluation.mjs`):

| Symptom | Cause | Lever | Fix |
|---|---|---|---|
| Edits wrong files | scope too broad | `TOOL_SCOPE` | narrow tools, add path-scoped instructions |
| Cannot install deps | missing setup | `SETUP_ENVIRONMENT` | fix setup steps / package auth |
| Cannot reach a service | external access | `SETUP_ENVIRONMENT` | check MCP config, secret, firewall |
| Repeats work | missing durable state | `MEMORY_STATE` | persist an artifact or session state |
| Asks questions in CI | interactive prompt | `WORKFLOW` | run non-interactively (`--no-ask-user`) |
| Stale style | stale context | `INSTRUCTIONS` | update instructions/memory, re-verify branch |
| Agents conflict | shared branch | `WORKFLOW` | disjoint ownership, concurrency control |
| Blocked after push | approval needed | `WORKFLOW` | "Approve and run workflows" |
| Artifact missing | wrong path/retention | `WORKFLOW` | fix path, use `if-no-files-found: error` |

## 3. Tune in precedence order
`PROMPT_TASK` → `INSTRUCTIONS` → `TOOL_SCOPE` → `SETUP_ENVIRONMENT` → `WORKFLOW` → `REPO_STATE` →
`MEMORY_STATE` → **`MODEL_CHOICE` last**. Stop at the first lever that explains the failure.

## 4. Record durable evidence
- Let `.github/actions/evaluate/action.yml` write `evaluation/report.md` to `$GITHUB_STEP_SUMMARY`
  and upload the `evaluation-report` artifact (`if-no-files-found: error`).
- Record a keyed `EvaluationRecord` (`branch@shortSha`) via `recordEvaluation()` when comparing
  runs programmatically.
- Never silence CodeQL or a failing test to make a check green; fix the underlying code. And never
  put a credential in the report — a redacted value is still a leak if it is usable.

## 5. Verify the fix
Re-run the smallest command covering the change, confirm the signal flips to passed, and paste the
exact command + result into `.github/pull_request_template.md`.
