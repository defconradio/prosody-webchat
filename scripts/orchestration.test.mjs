/**
 * GH-600 Domain 5 tests: coordination planning, disjoint ownership, durable
 * handoffs, and deterministic consolidation.
 *
 * Run:  node --test scripts/orchestration.test.mjs
 * Deterministic by design — the slice is pure, so every case reads the same in
 * CI and locally. No wall clock, no randomness, no filesystem.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AgentRole,
  CONSOLIDATION_ROLE,
  ROLE_ORDER,
  ROLE_PROFILES,
  HandoffStatus,
  pathsOverlap,
  findOwnershipConflicts,
  concurrencyGroupFor,
  planOrchestration,
  createHandoff,
  validateHandoff,
  consolidateHandoffs,
  renderConsolidationReport,
} from './orchestration.mjs';

test('ROLE_ORDER is deterministic and excludes the consolidation group', () => {
  assert.deepEqual([...ROLE_ORDER], [AgentRole.REVIEWER, AgentRole.AUDITOR, AgentRole.VERIFIER]);
  assert.ok(!ROLE_ORDER.includes(CONSOLIDATION_ROLE));
});

test('every specialist declares a least-privilege tool set and a unique handoff artifact', () => {
  const artifacts = new Set();
  for (const role of ROLE_ORDER) {
    const profile = ROLE_PROFILES[role];
    assert.ok(profile.tools.length > 0, `${role} declares no tools`);
    assert.ok(!profile.tools.includes('edit'), `${role} must not edit files`);
    artifacts.add(profile.artifact);
  }
  assert.equal(artifacts.size, ROLE_ORDER.length);
});

test('pathsOverlap treats dir/** as owning everything under dir, and bare paths as exact', () => {
  assert.equal(pathsOverlap('.github/**', '.github/workflows/x.yml'), true);
  assert.equal(pathsOverlap('style.css', 'style.css'), true);
  assert.equal(pathsOverlap('style.css', 'walk/**'), false);
  assert.equal(pathsOverlap('walk/**', 'walk/walk.css'), true);
  assert.equal(pathsOverlap('scripts/**', '.github/**'), false);
  assert.equal(pathsOverlap('web/**', 'web/account/account.js'), true);
  assert.equal(pathsOverlap('web/**', 'auth-bridge/src/**'), false);
});

test('specialist ownership is disjoint so parallel agents cannot fight over a file', () => {
  assert.deepEqual(findOwnershipConflicts(), []);
});

test('overlapping ownership is detected instead of being silently merged', () => {
  const conflicts = findOwnershipConflicts({
    [AgentRole.REVIEWER]: { role: AgentRole.REVIEWER, owns: ['style.css'] },
    [AgentRole.AUDITOR]: { role: AgentRole.AUDITOR, owns: ['style.css', 'docs/**'] },
  });
  assert.deepEqual(conflicts, [
    { paths: ['style.css', 'style.css'], roles: [AgentRole.REVIEWER, AgentRole.AUDITOR] },
  ]);
});

test('concurrencyGroupFor groups by head ref and falls back to the run id', () => {
  assert.equal(concurrencyGroupFor('Agent Orchestration', 'feat/x', '123'), 'Agent Orchestration-feat/x');
  assert.equal(concurrencyGroupFor('Agent Orchestration', '', '123'), 'Agent Orchestration-123');
  assert.equal(concurrencyGroupFor('Agent Orchestration', null, '123'), 'Agent Orchestration-123');
});

test('planOrchestration runs specialists in parallel and makes consolidation wait for all of them', () => {
  const plan = planOrchestration({ task: 'review PR #42', roles: [AgentRole.VERIFIER, AgentRole.REVIEWER] });
  assert.deepEqual(plan.roles, [AgentRole.REVIEWER, AgentRole.VERIFIER]);
  assert.deepEqual(plan.consolidation.needs, [AgentRole.REVIEWER, AgentRole.VERIFIER]);
  assert.equal(plan.consolidation.role, CONSOLIDATION_ROLE);
  assert.deepEqual(plan.matrix, { roles: [AgentRole.REVIEWER, AgentRole.VERIFIER], failFast: false });
  for (const specialist of plan.specialists) {
    assert.deepEqual(specialist.needs, [], `${specialist.role} must not depend on a peer`);
  }
});

test('cancelling stale runs is the default overlap control', () => {
  const plan = planOrchestration({ task: 't' });
  assert.equal(plan.concurrency.cancelInProgress, true);
  assert.equal(plan.concurrency.workflow, 'Agent Orchestration');
});

test('createHandoff copies its findings and evidence rather than aliasing them', () => {
  const findings = ['missing alt text'];
  const handoff = createHandoff({
    role: AgentRole.REVIEWER,
    task: 't',
    status: HandoffStatus.BLOCKED,
    summary: 'blocked',
    findings,
  });
  findings.push('added later');
  assert.deepEqual(handoff.findings, ['missing alt text']);
});

test('validateHandoff rejects missing roles, tasks, summaries and unknown statuses', () => {
  assert.deepEqual(validateHandoff(null), ['Handoff is missing or not an object']);
  assert.equal(validateHandoff({ role: AgentRole.AUDITOR, task: 't', status: 'maybe', summary: 's' }).length, 1);
  assert.equal(validateHandoff({ role: AgentRole.AUDITOR, task: 't', status: HandoffStatus.PASSED, summary: '' }).length, 1);
  assert.deepEqual(
    validateHandoff({ role: AgentRole.AUDITOR, task: 't', status: HandoffStatus.PASSED, summary: 's' }),
    []
  );
});

test('consolidateHandoffs is ok only when every configured role reported passed', () => {
  const result = consolidateHandoffs(
    [
      createHandoff({ role: AgentRole.VERIFIER, task: 't', status: HandoffStatus.PASSED, summary: '20 tests pass' }),
      createHandoff({ role: AgentRole.REVIEWER, task: 't', status: HandoffStatus.PASSED, summary: 'no regressions' }),
      createHandoff({ role: AgentRole.AUDITOR, task: 't', status: HandoffStatus.PASSED, summary: 'least privilege kept' }),
    ],
    { task: 't' }
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.handoffs.map((h) => h.role), [...ROLE_ORDER]);
});

test('a missing handoff artifact fails consolidation loudly', () => {
  const result = consolidateHandoffs(
    [createHandoff({ role: AgentRole.REVIEWER, task: 't', status: HandoffStatus.PASSED, summary: 'ok' })],
    { task: 't' }
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, [AgentRole.AUDITOR, AgentRole.VERIFIER]);
});

test('a blocked handoff fails consolidation even when every role reported', () => {
  const result = consolidateHandoffs(
    ROLE_ORDER.map((role) =>
      createHandoff({
        role,
        task: 't',
        status: role === AgentRole.AUDITOR ? HandoffStatus.BLOCKED : HandoffStatus.PASSED,
        summary: role === AgentRole.AUDITOR ? 'blocked' : 'ok',
        findings: role === AgentRole.AUDITOR ? ['workflow uses contents: write'] : [],
      })
    )
  );
  assert.equal(result.ok, false);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].role, AgentRole.AUDITOR);
  assert.match(renderConsolidationReport(result), /workflow uses contents: write/);
});

test('a malformed handoff is reported instead of being counted as evidence', () => {
  const result = consolidateHandoffs(
    [{ role: AgentRole.REVIEWER, task: 't', status: 'PASSED', summary: 'ok' }],
    { roles: [AgentRole.REVIEWER] }
  );
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 1);
  assert.deepEqual(result.handoffs, []);
});

test('consolidation is order-independent but the report is deterministically sorted', () => {
  const shuffled = [
    createHandoff({ role: AgentRole.VERIFIER, task: 't', status: HandoffStatus.PASSED, summary: 'v' }),
    createHandoff({ role: AgentRole.AUDITOR, task: 't', status: HandoffStatus.PASSED, summary: 'a' }),
    createHandoff({ role: AgentRole.REVIEWER, task: 't', status: HandoffStatus.PASSED, summary: 'r' }),
  ];
  const forward = consolidateHandoffs(shuffled, { task: 't' });
  const reverse = consolidateHandoffs([...shuffled].reverse(), { task: 't' });
  assert.deepEqual(forward.handoffs.map((h) => h.role), [...ROLE_ORDER]);
  assert.deepEqual(reverse.handoffs.map((h) => h.role), [...ROLE_ORDER]);
  assert.equal(renderConsolidationReport(forward), renderConsolidationReport(reverse));
});

test('the report marks missing roles and states the verdict', () => {
  const failing = renderConsolidationReport(
    consolidateHandoffs(
      [createHandoff({ role: AgentRole.REVIEWER, task: 't', status: HandoffStatus.PASSED, summary: 'ok' })],
      { task: 't' }
    )
  );
  assert.match(failing, /⚠️ missing/);
  assert.match(failing, /\*\*Result: coordination blocked\*\*/);

  const passing = renderConsolidationReport(
    consolidateHandoffs(
      ROLE_ORDER.map((role) =>
        createHandoff({ role, task: 't', status: HandoffStatus.PASSED, summary: 'ok' })
      )
    )
  );
  assert.match(passing, /\*\*Result: all coordinated roles passed\.\*\*/);
});

test('unexpected roles are surfaced and ignored, never silently merged', () => {
  const result = consolidateHandoffs(
    [
      createHandoff({ role: AgentRole.REVIEWER, task: 't', status: HandoffStatus.PASSED, summary: 'ok' }),
      createHandoff({ role: 'intruder', task: 't', status: HandoffStatus.PASSED, summary: 'ok' }),
    ],
    { roles: [AgentRole.REVIEWER] }
  );
  assert.deepEqual(result.unexpected, ['intruder']);
  assert.equal(result.handoffs.length, 1);
  assert.equal(result.ok, true);
  assert.match(renderConsolidationReport(result), /Unexpected roles ignored/);
});
