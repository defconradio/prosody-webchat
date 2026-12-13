/**
 * GH-600 Domain 4 domain slice: evaluation signals, root-cause diagnosis,
 * tuning precedence, and durable evaluation records.
 *
 * Pure functions and an in-memory repository — no fs, no process, no network.
 * This is the JavaScript counterpart of the Kotlin slice in KMP-scaffold
 * (EvaluationModels.kt / DiagnoseRootCauseUseCase.kt / EvaluateRunUseCase.kt /
 * RecordEvaluationUseCase.kt): same semantics, native toolchain (node:test,
 * zero dependencies, no package.json in this repo).
 *
 * Rules encoded here (see .github/instructions/evaluation-tuning.instructions.md):
 *   - Evidence, not opinion: every evaluation cites concrete signals.
 *   - Deterministic triage: known symptoms map to a cause, lever, and fix.
 *   - Cheapest lever first: recommendations de-duplicate by lever and sort by
 *     TUNING_LEVER_ORDER, keeping MODEL_CHOICE last.
 */

export const EvaluationSignal = Object.freeze({
  TESTS: 'TESTS',
  LINT_TYPECHECK: 'LINT_TYPECHECK',
  CODE_SCANNING: 'CODE_SCANNING',
  SECRET_SCANNING: 'SECRET_SCANNING',
  DEPENDENCY_REVIEW: 'DEPENDENCY_REVIEW',
  WORKFLOW_LOGS: 'WORKFLOW_LOGS',
  WORKFLOW_ARTIFACTS: 'WORKFLOW_ARTIFACTS',
  SESSION_LOGS: 'SESSION_LOGS',
  PR_REVIEW: 'PR_REVIEW',
  AUDIT_LOGS: 'AUDIT_LOGS',
});

/**
 * Tuning levers in Domain 4 precedence order (cheapest / highest-leverage first,
 * MODEL_CHOICE deliberately last).
 */
export const TUNING_LEVER_ORDER = Object.freeze([
  'PROMPT_TASK',
  'INSTRUCTIONS',
  'TOOL_SCOPE',
  'SETUP_ENVIRONMENT',
  'WORKFLOW',
  'REPO_STATE',
  'MEMORY_STATE',
  'MODEL_CHOICE',
]);

export const TuningLever = Object.freeze({
  PROMPT_TASK: 'PROMPT_TASK',
  INSTRUCTIONS: 'INSTRUCTIONS',
  TOOL_SCOPE: 'TOOL_SCOPE',
  SETUP_ENVIRONMENT: 'SETUP_ENVIRONMENT',
  WORKFLOW: 'WORKFLOW',
  REPO_STATE: 'REPO_STATE',
  MEMORY_STATE: 'MEMORY_STATE',
  MODEL_CHOICE: 'MODEL_CHOICE',
});

export const FailureSignature = Object.freeze({
  WRONG_FILES_EDITED: 'WRONG_FILES_EDITED',
  DEPENDENCY_INSTALL_FAILED: 'DEPENDENCY_INSTALL_FAILED',
  EXTERNAL_SERVICE_UNREACHABLE: 'EXTERNAL_SERVICE_UNREACHABLE',
  REPEATED_WORK: 'REPEATED_WORK',
  INTERACTIVE_PROMPT_IN_CI: 'INTERACTIVE_PROMPT_IN_CI',
  STALE_STYLE: 'STALE_STYLE',
  SHARED_BRANCH_CONFLICT: 'SHARED_BRANCH_CONFLICT',
  WORKFLOW_BLOCKED_AFTER_PUSH: 'WORKFLOW_BLOCKED_AFTER_PUSH',
  ARTIFACT_MISSING: 'ARTIFACT_MISSING',
});

export const FAILURE_SYMPTOMS = Object.freeze({
  [FailureSignature.WRONG_FILES_EDITED]: 'Agent edits files outside the intended scope',
  [FailureSignature.DEPENDENCY_INSTALL_FAILED]: 'Agent cannot install dependencies',
  [FailureSignature.EXTERNAL_SERVICE_UNREACHABLE]: 'Agent cannot reach an external service',
  [FailureSignature.REPEATED_WORK]: 'Agent repeats work that was already done',
  [FailureSignature.INTERACTIVE_PROMPT_IN_CI]: 'Agent asks questions during a CI run',
  [FailureSignature.STALE_STYLE]: 'Agent produces stale style or conventions',
  [FailureSignature.SHARED_BRANCH_CONFLICT]: 'Multiple agents conflict over shared files',
  [FailureSignature.WORKFLOW_BLOCKED_AFTER_PUSH]: 'Workflow is blocked after an agent push',
  [FailureSignature.ARTIFACT_MISSING]: 'An expected workflow artifact is missing',
});

export const RootCause = Object.freeze({
  SCOPE_TOO_BROAD: 'SCOPE_TOO_BROAD',
  MISSING_SETUP: 'MISSING_SETUP',
  EXTERNAL_ACCESS: 'EXTERNAL_ACCESS',
  MISSING_DURABLE_STATE: 'MISSING_DURABLE_STATE',
  INTERACTIVE_PROMPT: 'INTERACTIVE_PROMPT',
  STALE_CONTEXT: 'STALE_CONTEXT',
  SHARED_BRANCH_CONFLICT: 'SHARED_BRANCH_CONFLICT',
  APPROVAL_REQUIRED: 'APPROVAL_REQUIRED',
  ARTIFACT_MISSING: 'ARTIFACT_MISSING',
  UNKNOWN: 'UNKNOWN',
});

/**
 * Creates a single observed signal entry with human-readable evidence detail.
 * @param {{signal: string, passed: boolean, detail?: string}} init
 */
export function createEvaluationEvidence({ signal, passed, detail = '' }) {
  return { signal, passed: Boolean(passed), detail };
}

/**
 * Deterministic Domain 4 root-cause table: maps a FailureSignature to its
 * cause, symptom, tuning lever, and concrete fix.
 * @param {string} signature
 */
export function diagnoseRootCause(signature) {
  switch (signature) {
    case FailureSignature.WRONG_FILES_EDITED:
      return {
        cause: RootCause.SCOPE_TOO_BROAD,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.TOOL_SCOPE,
        fix: "Narrow the agent's tool set and add path-scoped instructions for the intended area.",
      };
    case FailureSignature.DEPENDENCY_INSTALL_FAILED:
      return {
        cause: RootCause.MISSING_SETUP,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.SETUP_ENVIRONMENT,
        fix: 'Add the missing setup steps and package authentication to the runner environment.',
      };
    case FailureSignature.EXTERNAL_SERVICE_UNREACHABLE:
      return {
        cause: RootCause.EXTERNAL_ACCESS,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.SETUP_ENVIRONMENT,
        fix: 'Verify the MCP configuration, required secret, and firewall allowlist for the service.',
      };
    case FailureSignature.REPEATED_WORK:
      return {
        cause: RootCause.MISSING_DURABLE_STATE,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.MEMORY_STATE,
        fix: 'Persist progress in a durable artifact or session state so later runs can resume.',
      };
    case FailureSignature.INTERACTIVE_PROMPT_IN_CI:
      return {
        cause: RootCause.INTERACTIVE_PROMPT,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.WORKFLOW,
        fix: 'Run the agent non-interactively in CI (for example with --no-ask-user).',
      };
    case FailureSignature.STALE_STYLE:
      return {
        cause: RootCause.STALE_CONTEXT,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.INSTRUCTIONS,
        fix: 'Update instructions/memory to the current conventions and re-verify against the branch.',
      };
    case FailureSignature.SHARED_BRANCH_CONFLICT:
      return {
        cause: RootCause.SHARED_BRANCH_CONFLICT,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.WORKFLOW,
        fix: 'Give agents disjoint file ownership and add concurrency control for the shared branch.',
      };
    case FailureSignature.WORKFLOW_BLOCKED_AFTER_PUSH:
      return {
        cause: RootCause.APPROVAL_REQUIRED,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.WORKFLOW,
        fix: "Use the 'Approve and run workflows' gate; this is an accountability step, not a build error.",
      };
    case FailureSignature.ARTIFACT_MISSING:
      return {
        cause: RootCause.ARTIFACT_MISSING,
        symptom: FAILURE_SYMPTOMS[signature],
        lever: TuningLever.WORKFLOW,
        fix: 'Check the artifact path and retention, and fail loudly with if-no-files-found: error.',
      };
    default:
      return {
        cause: RootCause.UNKNOWN,
        symptom: `Unrecognized failure signature: ${String(signature)}`,
        lever: TuningLever.PROMPT_TASK,
        fix: 'Inspect workflow logs and artifacts before changing instructions or model choice.',
      };
  }
}

/**
 * Evaluates a run from observed signals and any failure signatures.
 * Returns { signals, findings, failedSignals, isHealthy, recommendations }.
 * Recommendations are de-duplicated by tuning lever and ordered by
 * TUNING_LEVER_ORDER so the cheapest, highest-leverage fix is always first.
 *
 * @param {Array<{signal: string, passed: boolean, detail?: string}>} signals
 * @param {string[]} [symptoms=[]]
 */
export function evaluateRun(signals, symptoms = []) {
  const normalizedSignals = signals.map(createEvaluationEvidence);
  const findings = symptoms.map(diagnoseRootCause);
  const failedSignals = normalizedSignals.filter((entry) => !entry.passed);
  const isHealthy = failedSignals.length === 0 && findings.length === 0;

  const seenLevers = new Set();
  const recommendations = [];
  for (const finding of findings) {
    if (!seenLevers.has(finding.lever)) {
      seenLevers.add(finding.lever);
      recommendations.push(finding);
    }
  }
  recommendations.sort(
    (a, b) => TUNING_LEVER_ORDER.indexOf(a.lever) - TUNING_LEVER_ORDER.indexOf(b.lever)
  );

  return {
    signals: normalizedSignals,
    findings,
    failedSignals,
    isHealthy,
    recommendations,
  };
}

/**
 * In-memory persistence seam for keyed evaluation records (`branch@shortSha`).
 * Single-process only: in CI, durable evidence lives in workflow artifacts,
 * job summaries, and PR comments.
 */
export function createInMemoryEvaluationRecordRepository() {
  const recordsByKey = new Map();
  return {
    save(record) {
      const list = recordsByKey.get(record.key) ?? [];
      recordsByKey.set(record.key, [...list, record]);
    },
    latest(key) {
      const list = recordsByKey.get(key);
      return list && list.length ? list[list.length - 1] : null;
    },
    history(key) {
      return [...(recordsByKey.get(key) ?? [])];
    },
  };
}

/**
 * Evaluates a run and persists a durable, keyed snapshot (`branch@shortSha`).
 * Pass `recordedAtEpochMillis` explicitly so tests stay deterministic.
 *
 * @param {ReturnType<createInMemoryEvaluationRecordRepository>} repository
 * @param {{key: string, signals: Array<{signal: string, passed: boolean, detail?: string}>, symptoms?: string[], recordedAtEpochMillis: number}} params
 */
export function recordEvaluation(
  repository,
  { key, signals, symptoms = [], recordedAtEpochMillis }
) {
  const record = {
    key,
    report: evaluateRun(signals, symptoms),
    recordedAtEpochMillis,
  };
  repository.save(record);
  return record;
}
