# GH-600 Domain 1: Agent Architecture & SDLC Pattern Guide

> **Target Profile:** `defconradio`
> **Standard:** GH-600: Developing in Agentic AI Systems — Domain 1 (Prepare Agent Architecture and SDLC Processes)
> **Applicable Repository:** `defconradio/prosody-webchat` (Prosody + auth-bridge + static Converse.js client)
> **Reference:** [GH-600 Public Study Guide §2](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74#2-domain-1-prepare-agent-architecture-and-sdlc-processes)

---

## 1. Core Philosophy: Planning vs. Execution

Planning is reviewable intent. Execution changes state. For this repository the split matters more
than usual, because the code provisions **XMPP credentials** and **verifies Firebase tokens** — a
wrong change here leaks accounts, not just style.

Use a plan first for:

- Any change under `auth-bridge/src/**` (credential generation, token verification, rate limits).
- Any change to `server/modules/mod_internal_provision.lua` or `server/prosody.cfg.lua.template`.
- Any change to `server/Caddyfile` (CSP, headers, routing) or `firestore.rules`.
- Any change to `.github/workflows/**` or `docs/ruleset.json`.

Example plan artifact (stored in `docs/plans/`, or a PR body):

```markdown
# Agent plan

Goal: Stop the auth-bridge from leaking whether an email is registered.

Steps:
1. Inspect `sendReset` in `auth-bridge/src/service.mjs`.
2. Return a generic 200 body for unknown addresses.
3. Add a regression test for the unknown-address path.
4. Open a PR with risk notes.

Validation:
- `npm --prefix auth-bridge test` passes.
- The response body is byte-identical for known and unknown addresses.
- No secret appears in the test output or the PR body.
```

### What to notice

- **A plan is not validation.** It becomes useful when it is stored in an issue, PR, comment, file,
  or workflow artifact.
- **Success criteria must be testable.** "Improve the signup flow" is not a task; "return a generic
  200 for unknown addresses and cover it with a test" is.

---

## 2. SDLC Pattern (8-step cycle)

```text
[1. Scoped prompt / issue]
         │
         ▼
[2. Isolated feature branch]        (never work on main)
         │
         ▼
[3. Durable plan artifact]          (docs/plans/<task>-plan.md)
         │
         ▼
[4. Implementation]                 (bounded by .github/copilot-instructions.md)
         │
         ▼
[5. Local validation]               (node --check + node --test + bridge suite)
         │
         ▼
[6. Pull Request]                   (risk notes + validation evidence)
         │
         ▼
[7. CI: quality-gate + CodeQL]      (concurrency control + status checks)
         │
         ▼
[8. Human review & merge]           (ruleset gates main)
```

### Detailed breakdown

1. **Task definition.** State the autonomy level explicitly:
   - **Low** — read, search, summarize, plan. Reviewers and auditors.
   - **Medium** — edit, run tests, open a PR. The default implementer.
   - **High** — MCP, workflow modification, agent orchestration. Requires narrow tools, hooks,
     workflow approval, and an audit trail.
2. **Branch isolation.** `git checkout -b feat/<task-name>` from `main`.
3. **Durable plan.** For non-trivial work, commit `docs/plans/<task>-plan.md` with goal, boundaries,
   steps, and exact validation commands.
4. **Implementation with guardrails.** Obey `.github/copilot-instructions.md` and the path-scoped
   `.github/instructions/*.instructions.md`. Never commit `.env`, `secrets/`, or `*.scp`.
5. **Local validation.** `node --check` over every JS file, `node --test scripts/converse-config.test.mjs`,
   and `npm --prefix auth-bridge test`.
6. **Pull request.** Populate `.github/pull_request_template.md` — the Risk Notes section exists
   because this stack has credential-handling blast radius.
7. **CI concurrency + ruleset.** The required contexts are `quality-gate / quality-gate` and
   `analyze (javascript-typescript)` (see `docs/ruleset.json`).
8. **Human review & merge.** The ruleset requires one approving review, strict up-to-date status
   checks, thread resolution, and no force pushes.

---

## 3. Autonomy Levels for This Repository

| Level | Agent can do | Typical tools | Controls | Example task |
|---|---|---|---|---|
| Low | Read, search, summarize, plan | `read`, `search` | no write, no shell | Audit `firestore.rules` for over-permissive reads |
| Medium | Edit files, run tests, open PR | `read`, `search`, `edit`, `execute` | PR checks, required review | Fix a validation bug in `validation.mjs` + test |
| High | Modify workflows, coordinate agents | `agent`, shell | narrow tools, hooks, approvals, audit | Change the ruleset or add a CI workflow |

### Traps

- "Tell the agent to be careful" is not a control.
- An agent-generated plan does not prove the implementation is safe.
- High autonomy requires enforceable controls: permissions, reviews, scans, rulesets, hooks, logs.
- Do not let agents make unreviewed changes to protected or credential-bearing paths.

---

## 4. Inputs, Outputs, and Controls

| Element | Example in this repository |
|---|---|
| Input | issue, failing test, PR comment, workflow log, audit-log event |
| Output | branch, commit, PR, test artifact, job summary |
| Success criteria | bridge suite green, `node --check` clean, CodeQL clean, reviewer approves |
| Control | required checks, ruleset, limited tools, human review |
| Evidence | session log, PR diff, workflow logs, `evaluation-report` artifact |

---

## 5. Repository Implementation Map

```text
prosody-webchat/
├── .github/
│   ├── copilot-instructions.md       # repo-wide rules (Domain 1)
│   ├── pull_request_template.md      # risk notes + validation evidence
│   ├── instructions/                 # path-scoped rules (Domains 3-6)
│   ├── agents/                       # least-privilege profiles (Domain 2)
│   ├── skills/                       # reusable playbooks (Domains 3-6)
│   ├── hooks/                        # interception layer (Domain 6)
│   └── workflows/                    # validation layer (Domains 2, 4, 5)
├── docs/
│   ├── plans/                        # durable plan artifacts
│   ├── ruleset.json                  # enforcing layer (Domain 6)
│   └── GH-600-Domain-*-Guide.md      # these guides
└── scripts/
    ├── session-state.mjs             # Domain 3 slice
    ├── evaluation.mjs                # Domain 4 slice
    ├── orchestration.mjs             # Domain 5 slice
    └── guardrails.mjs                # Domain 6 slice
```

---

## 6. Validation

```bash
node --check web/config.js web/bootstrap.js web/main.js web/account/account.js
node --check auth-bridge/src/*.mjs
node --test scripts/converse-config.test.mjs
npm --prefix auth-bridge test
```

---

## 7. Self-Check

- What makes a task suitable for an agent?
- What artifact proves the plan was reviewed?
- What GitHub control blocks an unreviewed merge onto `main`?
- What is the difference between agent guidance and enforceable policy?
