---
name: multi-agent-handoff
description: Plans multi-agent coordination with disjoint ownership and durable handoffs, then consolidates the results into one verdict.
---
# Multi-Agent Handoff (GH-600 Domain 5)

Use this playbook when a task could be split across several agents, when agents on one branch keep
stepping on each other, or when you must prove how parallel work was combined.

## 1. Decide: split or stay single-agent?

Split when **all** are true:

- Work divides cleanly by area and each area has a distinct owner.
- Roles have different expertise or different tool needs.
- Outputs can be merged and reviewed independently.
- Coordination costs less than doing the work serially.

Do **not** split when the task is inherently sequential, two roles must edit the same file, the
handoff is unclear, or integration cost dominates. A fake multi-agent pipeline is worse than one
bounded job.

## 2. Assign disjoint ownership

| Role | Owned paths | Tools |
|---|---|---|
| `reviewer` | `web/**`, `auth-bridge/src/**` | `read`, `search` |
| `auditor` | `.github/**`, `docs/**`, `server/**`, `docker-compose*.yml`, `firestore.rules` | `read`, `search` |
| `verifier` | `scripts/**` | `read`, `search`, `execute` |
| `consolidate` | _(no paths — waits on `needs`, merges artifacts)_ | `read` |

Verify with `findOwnershipConflicts()` in `scripts/orchestration.mjs` — it must report no conflicts.

## 3. Choose the coordination pattern

| Pattern | Shape | Use |
|---|---|---|
| Coordinator/worker | one planner + bounded workers | planning is separable from execution |
| Reviewer/verifier | one implements, another checks | independent verification is required |
| Pipeline | plan → implement → review → consolidate | strictly ordered stages |
| Matrix | same job, many roles (`matrix.role`) | roles differ only by input |
| `/fleet` | CLI decomposes into subagents | local, parallel, same repository |

This repository uses **matrix + `needs`**: `.github/workflows/orchestration.yml` runs the three
specialists as a matrix and consolidates with `needs: [specialist]`.

## 4. Hand off through artifacts

1. Each specialist writes `handoff/<role>.json` and appends it to `$GITHUB_STEP_SUMMARY`.
2. `actions/upload-artifact` publishes it with `if-no-files-found: error`.
3. `consolidate` downloads every handoff with `pattern: handoff-*`, `merge-multiple: true`.
4. `node scripts/orchestrate.mjs --dir handoff --out orchestration/report.md` merges them and exits
   non-zero on any missing or blocked handoff.

Weak handoff: *"the first agent told the second agent in chat."*

## 5. Prevent conflicts

- Separate branches for non-coordinated work; disjoint file ownership within one branch.
- `needs` for ordering, artifacts for state, `concurrency` for overlap.
- Required checks and review before merge (`docs/ruleset.json`).
- Never let two agents revert each other: if a path is owned, it has exactly one writer.

## 6. Same-PR-branch overlap control

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.head_ref || github.run_id }}
  cancel-in-progress: true
```

Use this when only the newest result matters. When **every** run must happen, use
`concurrency: {group: <name>, queue: max}` instead — and never both together.

## 7. Verify

```bash
node --test scripts/orchestration.test.mjs     # coordination slice
node --check scripts/orchestration.mjs scripts/orchestrate.mjs
```

Then paste the exact commands and results into `.github/pull_request_template.md`.
