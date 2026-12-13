/**
 * GH-600 Domain 3 domain slice: session state, resume and context drift.
 *
 * Pure functions and an in-memory repository — no fs, no process, no network.
 * This is the JavaScript counterpart of the Kotlin slice in apagar-org
 * (SessionState.kt / DetectContextDriftUseCase.kt): same semantics, native
 * toolchain (node:test, zero dependencies, no package.json in this repo).
 *
 * Rules encoded here (see .github/instructions/state-persistence.instructions.md):
 *   - Resume is keyed by a stable sessionId; reusing the id is what makes a run
 *     a resume instead of a fresh session.
 *   - Verify before you trust: a captured snapshot is compared against the
 *     current branch/commit/memory revision and drift is reported, never assumed.
 *   - Memory is not secret storage: this state holds coordinates only (ids,
 *     branches, SHAs, revisions, checkpoint text), never tokens or PII.
 */

/**
 * Durable, resumable snapshot of an agent session.
 * @param {{sessionId: string, branch: string, commitSha: string, memoryRevision?: number, checkpoints?: Array<{label: string, note: string, recordedAtEpochMillis: number}>}} init
 */
export function createSessionState(init) {
  return {
    sessionId: init.sessionId,
    branch: init.branch,
    commitSha: init.commitSha,
    memoryRevision: init.memoryRevision ?? 0,
    checkpoints: init.checkpoints ?? [],
  };
}

/** Newest checkpoint of a state, or null when none were recorded. */
export function latestCheckpoint(state) {
  return state.checkpoints.length ? state.checkpoints[state.checkpoints.length - 1] : null;
}

/**
 * Appends a checkpoint and returns a NEW state — the snapshot stays immutable
 * so a checkpoint can never retroactively alter what an earlier run saw.
 * @param {ReturnType<createSessionState>} state
 * @param {{label: string, note: string, recordedAtEpochMillis: number}} checkpoint
 */
export function appendCheckpoint(state, checkpoint) {
  return { ...state, checkpoints: [...state.checkpoints, checkpoint] };
}

/**
 * Stable session id keyed by branch@commit, matching durable-state.yml — a
 * later run computing the same id resumes the same snapshot.
 */
export function sessionIdFor(branch, commitSha) {
  return `branch-${branch.replace(/\//g, '-')}@${commitSha.slice(0, 7)}`;
}

/**
 * A reused sessionId means resume=true; a missing one means a fresh session.
 * (Provider keys and in-memory tool state are never part of this answer.)
 */
export function wasResumed(previousState) {
  return previousState != null;
}

/**
 * Detects context drift: the gap between what a session assumed and what is
 * currently true. Any reason set means the agent must re-read files, re-check
 * the branch/ref and re-run validation before continuing.
 *
 * @param {ReturnType<createSessionState>} captured - snapshot from the earlier run
 * @param {{branch: string, commitSha: string, memoryRevision: number}} current - the world now
 * @returns {{driftDetected: boolean, reasons: string[]}}
 */
export function detectContextDrift(captured, current) {
  const reasons = [];
  if (captured.branch !== current.branch) {
    reasons.push(`Branch drift: captured '${captured.branch}', current '${current.branch}'`);
  }
  if (captured.commitSha !== current.commitSha) {
    reasons.push(`Commit drift: captured '${captured.commitSha}', current '${current.commitSha}'`);
  }
  if (captured.memoryRevision !== current.memoryRevision) {
    reasons.push(
      `Memory drift: captured revision ${captured.memoryRevision}, ` +
      `current revision ${current.memoryRevision}`
    );
  }
  return { driftDetected: reasons.length > 0, reasons };
}

/**
 * Persistence seam (the port) for resumable session state.
 *
 * Single-process only: durable handoff for humans and other agents belongs in
 * GitHub artifacts (PRs, issues, workflow artifacts), not in hidden session
 * context. Mirrors deleteSession(): delete() is permanent for the session id.
 */
export function createInMemorySessionStateRepository() {
  const states = new Map();
  return {
    load(sessionId) {
      return states.get(sessionId) ?? null;
    },
    save(state) {
      states.set(state.sessionId, state);
    },
    delete(sessionId) {
      states.delete(sessionId);
    },
  };
}

/**
 * The write side of resume: loads the previous state for a stable sessionId
 * (preserving its memoryRevision), appends the checkpoint, and persists the
 * merged snapshot — exactly what lets a later run pick up where the previous
 * one stopped.
 *
 * @param {ReturnType<createInMemorySessionStateRepository>} repository
 * @param {{sessionId: string, branch: string, commitSha: string, checkpoint: {label: string, note: string, recordedAtEpochMillis: number}}} params
 */
export function recordCheckpoint(repository, { sessionId, branch, commitSha, checkpoint }) {
  const previous = repository.load(sessionId);
  const state = createSessionState({
    sessionId,
    branch,
    commitSha,
    memoryRevision: previous?.memoryRevision ?? 0,
    checkpoints: previous ? previous.checkpoints : [],
  });
  const merged = appendCheckpoint(state, checkpoint);
  repository.save(merged);
  return merged;
}