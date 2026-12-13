---
applyTo: "{.github/actions/evaluate/**,.github/workflows/**,scripts/evaluation*.mjs,docs/**}"
---
# Evaluation & Tuning Guidelines (GH-600 Domain 4)

- **Evaluate on evidence, not opinion:** every quality claim must cite an inspectable signal —
  `node --test` unit tests, `node --check` syntax checks, CodeQL, secret scanning, Dependabot,
  workflow logs, artifacts, session logs, PR review, or audit logs. No signal means no evaluation.
- **Capture evidence durably:** write verdicts to `$GITHUB_STEP_SUMMARY`, upload workflow
  artifacts (`evaluation-report`), or persist a keyed `EvaluationRecord` (`branch@shortSha`).
  Never leave the only copy of a result in chat or session memory.
- **Fail loudly on missing evidence:** an expected artifact or report that is absent is a failure,
  not a pass. Always upload evaluation artifacts with `if-no-files-found: error`.
- **Tune in precedence order:** `PROMPT_TASK` → `INSTRUCTIONS` → `TOOL_SCOPE` →
  `SETUP_ENVIRONMENT` → `WORKFLOW` → `REPO_STATE` → `MEMORY_STATE` → `MODEL_CHOICE` **last**.
  Reach for model choice only after the cheaper levers are ruled out; the order is encoded in
  `TUNING_LEVER_ORDER` in `scripts/evaluation.mjs`.
- **One fix per lever:** de-duplicate recommendations by `TuningLever` so a report never repeats
  the same advice and the highest-leverage fix sorts first.
- **Never suppress a scanner to go green:** do not dismiss CodeQL alerts without validating them as
  false positives, and never disable a failing test; fix the underlying code instead.
- **Least privilege in the gate:** keep workflows at `permissions: contents: read` unless a scan
  explicitly needs `security-events: write` (CodeQL) or `pull-requests: write` (PR comments).
  Never write secrets or tokens into reports, artifacts, or job summaries.
- **Keep the slice pure and deterministic:** `scripts/evaluation.mjs` must have zero external
  dependencies (no `fs`, `process`, or network), and `scripts/evaluation.test.mjs` must pass
  explicit timestamps so CI and local runs agree.
