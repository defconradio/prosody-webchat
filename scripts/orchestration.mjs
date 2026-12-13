/**
 * GH-600 Domain 5 domain slice: multi-agent coordination planning, disjoint file
 * ownership, durable handoffs, and deterministic consolidation.
 *
 * Pure functions only — no fs, no process, no network. This is the JavaScript
 * counterpart of the Kotlin coordination slice in the reference repos
 * (CoordinationPlan / HandoffArtifact / ConsolidateHandoffsUseCase): same
 * semantics, native toolchain (node:test, zero dependencies, no package.json).
 *
 * Rules encoded here (see .github/instructions/multi-agent-coordination.instructions.md):
 *   - Split only when work is genuinely parallel and disjoint; otherwise stay single-agent.
 *   - Ownership must be disjoint: two agents never own the same path.
 *   - Handoffs are durable artifacts (files, job summaries), never hidden chat state.
 *   - Missing or blocked handoff evidence fails consolidation loudly — a silently
 *     absent reviewer is not a pass (same rule as Domain 4).
 */

/** Specialists that may be coordinated on one task. */
export const AgentRole = Object.freeze({
  REVIEWER: 'reviewer',
  AUDITOR: 'auditor',
  VERIFIER: 'verifier',
});

/** Consolidation group — it waits for every specialist, so it is not a peer role. */
export const CONSOLIDATION_ROLE = 'consolidate';

/** Deterministic ordering: reports and matrix output never depend on map order. */
export const ROLE_ORDER = Object.freeze([
  AgentRole.REVIEWER,
  AgentRole.AUDITOR,
  AgentRole.VERIFIER,
]);

/** Roles whose handoff files never overlap: nothing to merge back. */
export const ARTIFACT_MERGEABLE = false;

/**
 * Least-privilege profiles for each specialist. `owns` holds the disjoint globs
 * the role is allowed to reason about; `tools` mirrors the custom-agent
 * frontmatter so a profile drift is testable.
 */
export const ROLE_PROFILES = Object.freeze({
  [AgentRole.REVIEWER]: Object.freeze({
    role: AgentRole.REVIEWER,
    agent: 'auth-reviewer',
    description: 'Reviews the chat client and the auth bridge for security and correctness regressions.',
    tools: Object.freeze(['read', 'search']),
    owns: Object.freeze(['web/**', 'auth-bridge/src/**']),
    artifact: 'handoff/reviewer.json',
    jobSummary: '### reviewer handoff',
  }),
  [AgentRole.AUDITOR]: Object.freeze({
    role: AgentRole.AUDITOR,
    agent: 'repo-auditor',
    description: 'Audits workflow permissions, required checks and least privilege.',
    tools: Object.freeze(['read', 'search']),
    owns: Object.freeze(['.github/**', 'docs/**', 'server/**', 'docker-compose*.yml', 'firestore.rules']),
    artifact: 'handoff/auditor.json',
    jobSummary: '### auditor handoff',
  }),
  [AgentRole.VERIFIER]: Object.freeze({
    role: AgentRole.VERIFIER,
    agent: 'verifier',
    description: 'Runs the deterministic syntax and unit-test gate, then reports evidence.',
    tools: Object.freeze(['read', 'search', 'execute']),
    owns: Object.freeze(['scripts/**']),
    artifact: 'handoff/verifier.json',
    jobSummary: '### verifier handoff',
  }),
});

/** Handoff status values. `blocked` is what makes consolidation fail. */
export const HandoffStatus = Object.freeze({
  PASSED: 'passed',
  BLOCKED: 'blocked',
});

/** Normalizes a glob to the prefix it owns (`src/**` -> `src`). */
function ownedPrefix(glob) {
  return glob.endsWith('/**') ? glob.slice(0, -3) : glob;
}

function isPrefixOf(prefix, path) {
  if (prefix === path) return true;
  return path.startsWith(`${prefix}/`);
}

/**
 * True when two ownership globs can claim the same file. A bare path owns only
 * itself; a `dir/**` glob owns everything under `dir`.
 */
export function pathsOverlap(a, b) {
  const left = ownedPrefix(a);
  const right = ownedPrefix(b);
  return isPrefixOf(left, right) || isPrefixOf(right, left);
}

/**
 * Conflict prevention: reports every path claimed by more than one role.
 * Returns [{ paths: [a, b], roles: [roleA, roleB] }] in deterministic order.
 *
 * @param {Record<string, {role: string, owns: readonly string[]}>} [profiles]
 */
export function findOwnershipConflicts(profiles = ROLE_PROFILES) {
  const roles = Object.keys(profiles).sort(
    (a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b)
  );
  const conflicts = [];
  for (let i = 0; i < roles.length; i += 1) {
    for (let j = i + 1; j < roles.length; j += 1) {
      const left = profiles[roles[i]];
      const right = profiles[roles[j]];
      for (const a of left.owns) {
        for (const b of right.owns) {
          if (pathsOverlap(a, b)) {
            conflicts.push({ paths: [a, b], roles: [left.role, right.role] });
          }
        }
      }
    }
  }
  return conflicts;
}

/**
 * Deterministic concurrency group for overlap control, matching the expression
 * used in every workflow in this repository:
 * `<workflow>-<head ref>` with the run id as fallback when no head ref exists.
 */
export function concurrencyGroupFor(workflow, headRef, runId) {
  return headRef ? `${workflow}-${headRef}` : `${workflow}-${runId}`;
}

/**
 * Plans the coordination graph: specialists run in parallel, consolidation
 * waits for all of them via `needs`. The plan is inert data — the workflow
 * encodes the same shape, and the test suite keeps the two from drifting.
 *
 * @param {{task: string, roles?: readonly string[]}} params
 */
export function planOrchestration({ task, roles = ROLE_ORDER }) {
  const ordered = [...roles].sort(
    (a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b)
  );
  return {
    task,
    roles: ordered,
    matrix: { roles: ordered, failFast: false },
    concurrency: {
      expression: '${workflow}-${headRef || runId}',
      cancelInProgress: true,
      workflow: 'Agent Orchestration',
    },
    specialists: ordered.map((role) => ({
      role,
      agent: ROLE_PROFILES[role].agent,
      needs: [],
      artifact: ROLE_PROFILES[role].artifact,
    })),
    consolidation: {
      role: CONSOLIDATION_ROLE,
      needs: ordered,
      artifact: 'orchestration/report.md',
    },
  };
}

/**
 * Builds the durable handoff record a specialist leaves for consolidation.
 * @param {{role: string, task: string, status: string, summary: string, findings?: string[], evidence?: string[]}} init
 */
export function createHandoff({
  role,
  task,
  status,
  summary,
  findings = [],
  evidence = [],
}) {
  return {
    role,
    task,
    status,
    summary,
    findings: [...findings],
    evidence: [...evidence],
  };
}

/** Validates one handoff record; returns a list of human-readable errors. */
export function validateHandoff(handoff) {
  const errors = [];
  if (!handoff || typeof handoff !== 'object') {
    return ['Handoff is missing or not an object'];
  }
  if (!handoff.role) errors.push('Handoff has no role');
  if (!handoff.task) errors.push(`Handoff for '${handoff.role}' has no task`);
  if (handoff.status !== HandoffStatus.PASSED && handoff.status !== HandoffStatus.BLOCKED) {
    errors.push(`Handoff for '${handoff.role}' has unknown status '${handoff.status}'`);
  }
  if (!handoff.summary) errors.push(`Handoff for '${handoff.role}' has no summary`);
  return errors;
}

/**
 * Consolidates specialist handoffs into one verdict.
 *
 * Missing evidence is a failure: a role that never reported is as bad as a role
 * that reported `blocked`. Consolidation therefore runs `if: always()` in CI.
 *
 * @param {Array<ReturnType<createHandoff>>} handoffs
 * @param {{roles?: readonly string[], task?: string}} [options]
 */
export function consolidateHandoffs(handoffs, options = {}) {
  const roles = options.roles ?? ROLE_ORDER;
  const task = options.task ?? (handoffs[0]?.task ?? '');
  const byRole = new Map();
  const errors = [];

  for (const handoff of handoffs) {
    const problems = validateHandoff(handoff);
    if (problems.length) {
      errors.push(...problems);
      continue;
    }
    byRole.set(handoff.role, handoff);
  }

  const ordered = roles
    .filter((role) => byRole.has(role))
    .sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b))
    .map((role) => byRole.get(role));

  const missing = roles.filter((role) => !byRole.has(role));
  const failed = ordered.filter((handoff) => handoff.status === HandoffStatus.BLOCKED);
  const unexpected = [...byRole.keys()].filter((role) => !roles.includes(role));

  return {
    task,
    handoffs: ordered,
    missing,
    failed,
    unexpected,
    errors,
    ok: missing.length === 0 && failed.length === 0 && errors.length === 0,
  };
}

/** Renders the consolidated verdict as Markdown for an artifact and job summary. */
export function renderConsolidationReport(result) {
  const lines = [
    '# Domain 5 coordination report',
    '',
    result.task ? `**Task:** ${result.task}` : '',
  ].filter((line) => line !== '');

  lines.push('', '| Role | Status | Summary |', '|---|---|---|');
  for (const handoff of result.handoffs) {
    const mark = handoff.status === HandoffStatus.PASSED ? '✅ passed' : '❌ blocked';
    lines.push(`| \`${handoff.role}\` | ${mark} | ${handoff.summary} |`);
  }
  for (const role of result.missing) {
    lines.push(`| \`${role}\` | ⚠️ missing | no handoff artifact was produced |`);
  }

  if (result.failed.length) {
    lines.push('', '## Blockers', '');
    for (const handoff of result.failed) {
      for (const finding of handoff.findings) {
        lines.push(`- **${handoff.role}:** ${finding}`);
      }
    }
  }

  if (result.errors.length) {
    lines.push('', '## Malformed handoffs', '');
    for (const error of result.errors) lines.push(`- ${error}`);
  }

  if (result.unexpected.length) {
    lines.push('', `Unexpected roles ignored: ${result.unexpected.map((r) => `\`${r}\``).join(', ')}`);
  }

  lines.push(
    '',
    result.ok
      ? '**Result: all coordinated roles passed.**'
      : '**Result: coordination blocked** — missing or failing handoff evidence.',
    ''
  );
  return lines.join('\n');
}
