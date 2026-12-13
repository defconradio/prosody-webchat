# GH-600 Domain 4: Evaluation, Error Analysis & Tuning Guide

> **Target Profile:** `defconradio`
> **Standard:** GH-600: Developing in Agentic AI Systems — Domain 4 (Evaluation, Error Analysis, and Tuning)
> **Applicable Repository:** `defconradio/prosody-webchat` (Node 22 + static client)
> **Reference:** [GH-600 Public Study Guide §5](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74#5-domain-4-evaluation-error-analysis-and-tuning)

---

## 1. Core Philosophy: Evidence, Not Opinion

An agent saying "done" is not evidence. A green `node --test` run, a clean CodeQL report, and an
uploaded workflow artifact are evidence.

1. **No signal, no evaluation.** If a claim cannot be traced to an artifact or command output, it
   stays an opinion.
2. **Missing evidence is a failure.** An expected report that is absent must fail loudly
   (`if-no-files-found: error`), never pass silently.
3. **Tune the cheapest lever first.** Most failures are environment, workflow, or instruction
   problems, not model problems.

---

## 2. Evaluation Signals

| Signal | What it proves | Where it comes from here |
|---|---|---|
| `TESTS` | Behavior and credential handling still work | `node --test scripts/converse-config.test.mjs` + `npm --prefix auth-bridge test` |
| `LINT_TYPECHECK` | JS syntax is valid | `node --check` via `.github/workflows/evaluation.yml` |
| `CODE_SCANNING` | No known JS vulnerability patterns | `.github/workflows/codeql.yml` (`javascript-typescript`) |
| `SECRET_SCANNING` | No leaked credentials | GitHub-native secret scanning + push protection |
| `DEPENDENCY_REVIEW` | Dependency risk is reviewed | `.github/dependabot.yml` (`github-actions` + `npm`) |
| `WORKFLOW_LOGS` | What the run actually executed | GitHub Actions run logs |
| `WORKFLOW_ARTIFACTS` | Files the run produced | `evaluation-report` + `durable-state-*` |
| `SESSION_LOGS` | What the agent did and why | Copilot session logs (Domain 3) |
| `PR_REVIEW` | A human validated the change | PR threads + `.github/pull_request_template.md` |
| `AUDIT_LOGS` | Administrative trail | `docs/ruleset.json` + branch-protection audit log |

All of these are modelled by `EvaluationSignal` in [`scripts/evaluation.mjs`](../scripts/evaluation.mjs).

---

## 3. Root Cause Table

`diagnoseRootCause()` in `scripts/evaluation.mjs` is the executable form of this table:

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

**Domain-4-specific symptom for this repo:** *the bridge suite fails only in CI* — usually the
dependency tree differs from the lockfile. The fix is `npm ci` in the workflow
(`SETUP_ENVIRONMENT`), not loosening the test.

---

## 4. Tuning Levers & Precedence

`PROMPT_TASK` → `INSTRUCTIONS` → `TOOL_SCOPE` → `SETUP_ENVIRONMENT` → `WORKFLOW` → `REPO_STATE` →
`MEMORY_STATE` → **`MODEL_CHOICE` last**.

`TUNING_LEVER_ORDER` in `scripts/evaluation.mjs` encodes this order. `evaluateRun()`
de-duplicates recommendations by lever and sorts them by `TUNING_LEVER_ORDER`.

---

## 5. Artifact & Audit Evaluation

- **Job summary** — `.github/actions/evaluate/action.yml` appends `evaluation/report.md` to
  `$GITHUB_STEP_SUMMARY`.
- **Artifact** — `evaluation/` is uploaded as `evaluation-report` with `if-no-files-found: error`.
- **PR comment** — when `apagar_comment: true`, the report is posted with plain `gh pr comment`
  (non-fatal if permissions are restricted).
- **Keyed record** — `recordEvaluation(repo, { key: 'branch@shortSha', ... })` lets a later run
  compare against the previous snapshot.

### Artifact inputs

| Input | Meaning |
|---|---|
| `name` | artifact name |
| `path` | files/directories/globs |
| `retention-days` | retention period |
| `if-no-files-found` | `warn`, `error`, `ignore` |
| `overwrite` | replace same-name artifact |

Manual artifact deletion is logged as the audit event **`artifact.destroy`** — find the actor in the
organization/enterprise audit log by filtering `actor`, `repo`, `created_at`, `@timestamp`.

---

## 6. The Executable Slice

| Concern | JavaScript (here) |
|---|---|
| Signals, levers, signatures | `EvaluationSignal`, `TuningLever`, `FailureSignature`, `RootCause` |
| Root-cause table | `diagnoseRootCause()` |
| Run evaluation + precedence | `evaluateRun()` |
| Durable keyed record | `recordEvaluation()` + `createInMemoryEvaluationRecordRepository()` |

---

## 7. Repository Implementation Map

```text
prosody-webchat/
├── .github/
│   ├── actions/evaluate/action.yml            # tool-agnostic composite quality gate
│   ├── instructions/evaluation-tuning.instructions.md
│   ├── skills/root-cause-triage/SKILL.md      # symptom → cause → lever playbook
│   ├── workflows/evaluation.yml               # wires quality-gate.yml
│   ├── workflows/quality-gate.yml             # reusable workflow entry point
│   ├── workflows/codeql.yml                   # code scanning (required check)
│   └── dependabot.yml                         # dependency review signal
├── docs/
│   ├── GH-600-Domain-4-Evaluation-Guide.md    # this guide
│   └── ruleset.json                           # required status checks
└── scripts/
    ├── evaluation.mjs                         # signals, levers, root-cause table
    └── evaluation.test.mjs                    # deterministic node:test suite
```

---

## 8. Validation

```bash
node --test scripts/evaluation.test.mjs scripts/session-state.test.mjs
node --check scripts/evaluation.mjs
python3 -c "import yaml,glob; [yaml.safe_load(open(f)) for f in glob.glob('.github/workflows/*.yml')+['.github/actions/evaluate/action.yml','.github/dependabot.yml']]"
```

Domain purity: `scripts/evaluation.mjs` imports nothing — no `fs`, no `process`, no network.
