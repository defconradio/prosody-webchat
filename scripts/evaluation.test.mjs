/**
 * GH-600 Domain 4 tests: evaluation signals, root-cause diagnosis, tuning
 * precedence, and keyed evaluation records.
 *
 * Run:  node --test scripts/evaluation.test.mjs
 * Deterministic by design — no wall clock or randomness: every timestamp is
 * passed in, so the suite reads the same anywhere (CI or local).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EvaluationSignal,
  TuningLever,
  TUNING_LEVER_ORDER,
  FailureSignature,
  RootCause,
  createEvaluationEvidence,
  diagnoseRootCause,
  evaluateRun,
  createInMemoryEvaluationRecordRepository,
  recordEvaluation,
} from './evaluation.mjs';

test('TUNING_LEVER_ORDER puts PROMPT_TASK first and MODEL_CHOICE last', () => {
  assert.equal(TUNING_LEVER_ORDER[0], TuningLever.PROMPT_TASK);
  assert.equal(
    TUNING_LEVER_ORDER[TUNING_LEVER_ORDER.length - 1],
    TuningLever.MODEL_CHOICE
  );
});

test('diagnoseRootCause maps every known FailureSignature deterministically', () => {
  const expected = [
    [FailureSignature.WRONG_FILES_EDITED, RootCause.SCOPE_TOO_BROAD, TuningLever.TOOL_SCOPE],
    [FailureSignature.DEPENDENCY_INSTALL_FAILED, RootCause.MISSING_SETUP, TuningLever.SETUP_ENVIRONMENT],
    [FailureSignature.EXTERNAL_SERVICE_UNREACHABLE, RootCause.EXTERNAL_ACCESS, TuningLever.SETUP_ENVIRONMENT],
    [FailureSignature.REPEATED_WORK, RootCause.MISSING_DURABLE_STATE, TuningLever.MEMORY_STATE],
    [FailureSignature.INTERACTIVE_PROMPT_IN_CI, RootCause.INTERACTIVE_PROMPT, TuningLever.WORKFLOW],
    [FailureSignature.STALE_STYLE, RootCause.STALE_CONTEXT, TuningLever.INSTRUCTIONS],
    [FailureSignature.SHARED_BRANCH_CONFLICT, RootCause.SHARED_BRANCH_CONFLICT, TuningLever.WORKFLOW],
    [FailureSignature.WORKFLOW_BLOCKED_AFTER_PUSH, RootCause.APPROVAL_REQUIRED, TuningLever.WORKFLOW],
    [FailureSignature.ARTIFACT_MISSING, RootCause.ARTIFACT_MISSING, TuningLever.WORKFLOW],
  ];

  for (const [signature, expectedCause, expectedLever] of expected) {
    const finding = diagnoseRootCause(signature);
    assert.equal(finding.cause, expectedCause);
    assert.equal(finding.lever, expectedLever);
    assert.ok(finding.fix.length > 0, `expected concrete fix for ${signature}`);
  }
});

test('diagnoseRootCause returns UNKNOWN for unrecognized signature without reaching for MODEL_CHOICE', () => {
  const finding = diagnoseRootCause('SOMETHING_NEW');
  assert.equal(finding.cause, RootCause.UNKNOWN);
  assert.equal(finding.lever, TuningLever.PROMPT_TASK);
});

test('evaluateRun reports healthy when all signals pass and no symptoms exist', () => {
  const report = evaluateRun([
    createEvaluationEvidence({ signal: EvaluationSignal.TESTS, passed: true, detail: 'axe-core 0 violations' }),
    createEvaluationEvidence({ signal: EvaluationSignal.LINT_TYPECHECK, passed: true, detail: 'node --check OK' }),
  ]);
  assert.equal(report.isHealthy, true);
  assert.deepEqual(report.failedSignals, []);
  assert.deepEqual(report.recommendations, []);
});

test('evaluateRun marks report unhealthy when a signal fails even with no symptoms', () => {
  const report = evaluateRun([
    { signal: EvaluationSignal.TESTS, passed: true },
    { signal: EvaluationSignal.WORKFLOW_ARTIFACTS, passed: false, detail: 'evaluation-report missing' },
  ]);
  assert.equal(report.isHealthy, false);
  assert.equal(report.failedSignals.length, 1);
  assert.equal(report.failedSignals[0].signal, EvaluationSignal.WORKFLOW_ARTIFACTS);
});

test('recommendations sort by tuning precedence and de-duplicate by lever', () => {
  const report = evaluateRun(
    [{ signal: EvaluationSignal.WORKFLOW_LOGS, passed: false }],
    [
      FailureSignature.REPEATED_WORK,          // MEMORY_STATE (6)
      FailureSignature.ARTIFACT_MISSING,       // WORKFLOW (4)
      FailureSignature.INTERACTIVE_PROMPT_IN_CI, // WORKFLOW (4) — duplicate lever
      FailureSignature.WRONG_FILES_EDITED,     // TOOL_SCOPE (2)
      FailureSignature.STALE_STYLE,            // INSTRUCTIONS (1)
    ]
  );

  assert.equal(report.findings.length, 5);
  assert.deepEqual(
    report.recommendations.map((r) => r.lever),
    [
      TuningLever.INSTRUCTIONS,
      TuningLever.TOOL_SCOPE,
      TuningLever.WORKFLOW,
      TuningLever.MEMORY_STATE,
    ]
  );
});

test('recordEvaluation persists keyed snapshots and latest() returns the newest run', () => {
  const repo = createInMemoryEvaluationRecordRepository();
  const key = 'feat/domain-4@abc1234';
  assert.equal(repo.latest(key), null);

  const first = recordEvaluation(repo, {
    key,
    signals: [{ signal: EvaluationSignal.TESTS, passed: false, detail: '1 axe violation' }],
    symptoms: [FailureSignature.STALE_STYLE],
    recordedAtEpochMillis: 1000,
  });
  const second = recordEvaluation(repo, {
    key,
    signals: [{ signal: EvaluationSignal.TESTS, passed: true, detail: '0 axe violations' }],
    recordedAtEpochMillis: 2000,
  });

  assert.equal(first.report.isHealthy, false);
  assert.equal(second.report.isHealthy, true);
  assert.equal(repo.latest(key), second);
  assert.equal(repo.history(key).length, 2);
});
