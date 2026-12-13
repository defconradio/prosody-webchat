---
applyTo: "{.github/agents/**,.github/workflows/orchestration.yml,.github/skills/multi-agent-handoff/**,scripts/orchestration*.mjs,scripts/orchestrate.mjs,docs/**}"
---
# Multi-Agent Coordination Guidelines (GH-600 Domain 5)

- **Split only when the work is genuinely parallel.** Parallelize when roles have different
  expertise, outputs merge cleanly, and coordination costs less than doing it serially. Keep
  sequential work sequential — a chain of agents that must run in order is a single job with steps.
- **Ownership must be disjoint.** Two roles never own the same path: the `reviewer` owns the client
  and the bridge (`web/**`, `auth-bridge/src/**`), the `auditor` owns `.github/**`, `docs/**`,
  `server/**`, the compose files and `firestore.rules`, the `verifier` owns `scripts/**`. A new role
  without a disjoint area is not added. `findOwnershipConflicts()` in `scripts/orchestration.mjs` is
  the executable check and must stay empty.
- **Order with `needs`, never with sleeps.** Specialists run in parallel with
  `fail-fast: false`; the consolidation job declares `needs: [specialist]` and appears exactly once.
- **Handoff through durable artifacts.** Files, `upload-artifact`/`download-artifact`, job summaries
  and PR comments are the handoff. "The first agent told the second agent in chat" is not a handoff.
  The pure slice stays IO-free; only `scripts/orchestrate.mjs` touches the filesystem.
- **Missing evidence fails loudly.** A role that produced no handoff is a failure, not a pass — that
  is why consolidation runs with `if: always()`, uploads with `if-no-files-found: error`, the CLI
  exits non-zero, and `consolidateHandoffs().ok` is false.
- **Consolidate deterministically.** Reports order roles `reviewer`, `auditor`, `verifier` and never
  depend on map or filesystem iteration order; two shuffled inputs must render identical Markdown.
- **Control overlap with `concurrency`.** Group by `${{ github.workflow }}-${{ github.head_ref ||
  github.run_id }}` with `cancel-in-progress: true` when only the newest run on a shared PR branch
  matters. Never combine `cancel-in-progress: true` with `queue: max`.
- **Least privilege in every role.** Reviewers and auditors get `read` + `search` only; only the
  verifier may `execute`. No role edits files, and no handoff artifact ever contains a token, key,
  credential, or PII.
