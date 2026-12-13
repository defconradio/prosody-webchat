/**
 * GH-600 Domain 3 tests: resume, checkpoints and context drift.
 *
 * Run:  node --test scripts/session-state.test.mjs
 * Deterministic by design — no wall clock or randomness: every timestamp is
 * passed in, so the suite reads the same anywhere (CI or local).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSessionState,
  latestCheckpoint,
  appendCheckpoint,
  sessionIdFor,
  wasResumed,
  detectContextDrift,
  createInMemorySessionStateRepository,
  recordCheckpoint,
} from './session-state.mjs';

const CAPTURED = createSessionState({
  sessionId: 'branch-feat-x@abc1234',
  branch: 'feat/x',
  commitSha: 'abc1234def56789',
  memoryRevision: 2,
  checkpoints: [{ label: 'start', note: 'baseline', recordedAtEpochMillis: 1000 }],
});

const CURRENT = { branch: 'feat/x', commitSha: 'abc1234def56789', memoryRevision: 2 };

test('createSessionState defaults to revision 0 and no checkpoints', () => {
  const s = createSessionState({ sessionId: 's1', branch: 'main', commitSha: 'deadbeef' });
  assert.equal(s.memoryRevision, 0);
  assert.deepEqual(s.checkpoints, []);
  assert.equal(latestCheckpoint(s), null);
});

test('latestCheckpoint returns the newest entry', () => {
  assert.equal(latestCheckpoint(CAPTURED).label, 'start');
});

test('appendCheckpoint returns a new state and leaves the original untouched', () => {
  const next = appendCheckpoint(CAPTURED, {
    label: 'review',
    note: 'checked',
    recordedAtEpochMillis: 2000,
  });
  assert.equal(CAPTURED.checkpoints.length, 1, 'original must not mutate');
  assert.equal(next.checkpoints.length, 2);
  assert.equal(latestCheckpoint(next).label, 'review');
  assert.equal(next.memoryRevision, CAPTURED.memoryRevision);
  assert.equal(next.sessionId, CAPTURED.sessionId);
});

test('sessionIdFor builds the same id durable-state.yml computes (stable across runs)', () => {
  assert.equal(sessionIdFor('feat/x', 'abc1234def56789'), 'branch-feat-x@abc1234');
  assert.equal(
    sessionIdFor('feat/x', 'abc1234def56789'),
    sessionIdFor('feat/x', 'abc1234def56789'),
    'a stable id is what makes resume possible'
  );
});

test('wasResumed: reused id is a resume, missing id is a fresh session', () => {
  assert.equal(wasResumed(CAPTURED), true);
  assert.equal(wasResumed(null), false);
});

test('no drift: identical branch/commit/memory is clean', () => {
  const report = detectContextDrift(CAPTURED, CURRENT);
  assert.equal(report.driftDetected, false);
  assert.deepEqual(report.reasons, []);
});

test('branch drift is reported with both values', () => {
  const report = detectContextDrift(CAPTURED, { ...CURRENT, branch: 'main' });
  assert.equal(report.driftDetected, true);
  assert.deepEqual(report.reasons, [
    "Branch drift: captured 'feat/x', current 'main'",
  ]);
});

test('commit drift is reported with both SHAs', () => {
  const report = detectContextDrift(CAPTURED, { ...CURRENT, commitSha: 'fff9999' });
  assert.equal(report.driftDetected, true);
  assert.deepEqual(report.reasons, [
    "Commit drift: captured 'abc1234def56789', current 'fff9999'",
  ]);
});

test('memory drift is reported with both revisions', () => {
  const report = detectContextDrift(CAPTURED, { ...CURRENT, memoryRevision: 3 });
  assert.equal(report.driftDetected, true);
  assert.deepEqual(report.reasons, [
    'Memory drift: captured revision 2, current revision 3',
  ]);
});

test('multiple drifts accumulate every reason', () => {
  const report = detectContextDrift(CAPTURED, {
    branch: 'main',
    commitSha: 'fff9999',
    memoryRevision: 3,
  });
  assert.equal(report.driftDetected, true);
  assert.equal(report.reasons.length, 3);
});

test('repository: save/load round-trips and delete is permanent', () => {
  const repo = createInMemorySessionStateRepository();
  assert.equal(repo.load(CAPTURED.sessionId), null);
  repo.save(CAPTURED);
  assert.equal(repo.load(CAPTURED.sessionId), CAPTURED);
  repo.delete(CAPTURED.sessionId);
  assert.equal(repo.load(CAPTURED.sessionId), null, 'delete must erase (deleteSession semantics)');
});

test('recordCheckpoint on a new session starts at revision 0', () => {
  const repo = createInMemorySessionStateRepository();
  const state = recordCheckpoint(repo, {
    sessionId: 'fresh',
    branch: 'main',
    commitSha: 'abc1234',
    checkpoint: { label: 'first', note: 'boot', recordedAtEpochMillis: 5 },
  });
  assert.equal(state.memoryRevision, 0);
  assert.equal(state.checkpoints.length, 1);
  assert.equal(wasResumed(repo.load('fresh')), true);
});

test('recordCheckpoint on a reused sessionId appends and preserves memoryRevision', () => {
  const repo = createInMemorySessionStateRepository();
  repo.save(CAPTURED);
  const merged = recordCheckpoint(repo, {
    sessionId: CAPTURED.sessionId,
    branch: 'feat/x',
    commitSha: 'abc1234def56789',
    checkpoint: { label: 'resume', note: 'picking up', recordedAtEpochMillis: 3000 },
  });
  assert.equal(merged.memoryRevision, 2, 'memoryRevision must survive the resume');
  assert.equal(merged.checkpoints.length, 2);
  assert.equal(latestCheckpoint(merged).label, 'resume');
});