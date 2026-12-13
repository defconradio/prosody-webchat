# GH-600 Domain 5: Orchestrate Multi-Agent Coordination Guide

> **Target Profile:** `defconradio`
> **Standard:** GH-600: Developing in Agentic AI Systems — Domain 5 (Orchestrate Multi-Agent Coordination)
> **Applicable Repository:** `defconradio/prosody-webchat` (Node 22 + static client)
> **Reference:** [GH-600 Public Study Guide §6](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74#6-domain-5-orchestrate-multi-agent-coordination)

Domain 1 established the SDLC, Domain 2 equipped the tools, Domain 3 added resumable state, Domain 4
proved whether a change worked. **Domain 5 asks what happens when more than one agent works on the
same task**: how do they avoid stepping on each other, and how does a human audit what they produced
together?

---

## 1. Core Philosophy: Parallel, Disjoint, Auditable

Multi-agent coordination is a *cost*, not a feature.

1. **Split only genuinely parallel work.** If the task is sequential, or two roles must touch the
   same file, one bounded agent is better than a fake pipeline.
2. **One writer per path.** Overlapping ownership is a design bug, not a merge-time inconvenience.
3. **Hand off through artifacts.** A result that exists only inside an agent's chat is not a handoff
   — it cannot be reviewed, replayed, or audited.

---

## 2. When to Split — and When Not To

| Split when | Stay single-agent when |
|---|---|
| Work divides cleanly by area | The task is inherently sequential |
| Roles have different expertise or tools | Two roles must edit the same files |
| Outputs merge and review independently | The handoff format is unclear |
| Coordination is cheaper than serial work | Integration/review cost dominates |

**Coordination patterns:** Coordinator/worker · Reviewer/verifier · Pipeline · Matrix · `/fleet`.

This repository uses **matrix + `needs`**: three specialists run in parallel, one consolidation job
waits for all of them.

---

## 3. Disjoint Ownership

| Role | Owned paths | Tools | Why |
|---|---|---|---|
| `reviewer` | `web/**`, `auth-bridge/src/**` | `read`, `search` | credential + client correctness |
| `auditor` | `.github/**`, `docs/**`, `server/**`, `docker-compose*.yml`, `firestore.rules` | `read`, `search` | permissions, CSP, ruleset, least privilege |
| `verifier` | `scripts/**` | `read`, `search`, `execute` | runs the deterministic syntax/test gate |
| `consolidate` | _(none)_ | `read` | waits on `needs`, merges artifacts |

`pathsOverlap()` and `findOwnershipConflicts()` in `scripts/orchestration.mjs` make this an
executable check rather than a convention someone has to remember:

```js
import { findOwnershipConflicts } from '../scripts/orchestration.mjs';
findOwnershipConflicts(); // [] — no two roles claim the same path
```

A new role is only added once it has a disjoint area. If the "area" is really the same files, the
answer is to keep one agent.

---

## 4. Ordering, Handoff, and Consolidation

```mermaid
flowchart LR
  T[task] --> M{{matrix: reviewer, auditor, verifier}}
  M -->|handoff/reviewer.json| A1[artifact handoff-reviewer]
  M -->|handoff/auditor.json| A2[artifact handoff-auditor]
  M -->|handoff/verifier.json| A3[artifact handoff-verifier]
  A1 --> C[consolidate - needs: specialist]
  A2 --> C
  A3 --> C
  C --> R[orchestration/report.md + job summary]
```

- **Parallelism** comes from `strategy.matrix` with `fail-fast: false`.
- **Ordering** comes from `needs: [specialist]` — consolidation cannot start early.
- **Handoff** is a file: `handoff/<role>.json`, uploaded with `if-no-files-found: error`.
- **Consolidation** downloads every handoff (`pattern: handoff-*`, `merge-multiple: true`) and runs
  `node scripts/orchestrate.mjs`.

`consolidate` runs with `if: ${{ always() }}`: a missing handoff must fail loudly.

---

## 5. Conflict Prevention and Overlap Control

**Latest result is enough — cancel stale runs:**

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.head_ref || github.run_id }}
  cancel-in-progress: true
```

**Every run must happen — queue instead:**

```yaml
concurrency:
  group: production-agent-work
  queue: max
```

Never combine `queue: max` with `cancel-in-progress: true`.

---

## 6. Handoff Artifacts: Strong vs. Weak

| Strong handoff | Why |
|---|---|
| `handoff/<role>.json` | machine-readable status, findings, evidence |
| `orchestration/report.md` | the consolidated verdict |
| workflow artifact | survives the run, auditable later |
| `$GITHUB_STEP_SUMMARY` | readable without downloading anything |
| PR comment / review | the decision lives where review happens |

| Weak handoff | Why it fails |
|---|---|
| "The first agent told the second agent in chat" | invisible to reviewers, unreplayable |
| a status buried in session memory | dies with the session |
| a shared mutable file without a single writer | agents clobber each other |

---

## 7. The Executable Slice

| Concern | JavaScript (here) |
|---|---|
| Roles, ownership, concurrency rule | `AgentRole`, `ROLE_PROFILES`, `concurrencyGroupFor()` |
| Conflict detection | `pathsOverlap()`, `findOwnershipConflicts()` |
| Orchestration plan | `planOrchestration()` |
| Durable handoff | `createHandoff()`, `validateHandoff()` |
| Consolidation | `consolidateHandoffs()`, `renderConsolidationReport()` |
| IO seam | `scripts/orchestrate.mjs` |

```js
import { findOwnershipConflicts, planOrchestration } from '../scripts/orchestration.mjs';

findOwnershipConflicts();                     // [] — no shared paths
planOrchestration({ task: 'review PR #42' }); // specialists parallel, consolidate needs all three
```

The slice is IO-free by design: `scripts/orchestration.mjs` imports nothing.

---

## 8. Repository Implementation Map

```text
prosody-webchat/
├── .github/
│   ├── agents/coordination-orchestrator.agent.md
│   ├── agents/auth-reviewer.agent.md
│   ├── agents/repo-auditor.agent.md
│   ├── instructions/multi-agent-coordination.instructions.md
│   ├── skills/multi-agent-handoff/SKILL.md
│   └── workflows/orchestration.yml            # matrix + needs + artifacts
├── docs/GH-600-Domain-5-Multi-Agent-Guide.md  # this guide
└── scripts/
    ├── orchestration.mjs                      # pure slice
    ├── orchestration.test.mjs
    └── orchestrate.mjs                        # IO seam -> orchestration/report.md
```

---

## 9. Validation

```bash
node --test scripts/orchestration.test.mjs
node --check scripts/orchestration.mjs scripts/orchestrate.mjs
```
