/**
 * GH-600 Domain 6 tests: hook-policy validation, the preToolUse push guardrail,
 * hook-script integration, and control selection.
 *
 * Run:  node --test scripts/guardrails.test.mjs
 * Deterministic by design — pure functions plus fixed payloads; the only IO is
 * reading the committed hook files, so CI and local runs agree.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ControlType,
  HookDecision,
  HookEvent,
  matchesMatcher,
  validateHookConfig,
  extractGitPush,
  evaluatePreToolUse,
  renderPermissionDecision,
  selectControl,
  CONTROL_SELECTION,
} from './guardrails.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('matchesMatcher uses anchored full-match semantics', () => {
  assert.equal(matchesMatcher('bash', 'bash'), true);
  assert.equal(matchesMatcher('bash', 'bash2'), false);
  assert.equal(matchesMatcher('bash|powershell', 'powershell'), true);
  assert.equal(matchesMatcher('bash|powershell', 'git'), false);
  // An invalid regex must not match (and must not throw) — fail open, not crash.
  assert.equal(matchesMatcher('*', 'anything'), false);
  assert.equal(matchesMatcher('([', 'bash'), false);
  assert.equal(matchesMatcher(42, 'bash'), false);
});

test('HookEvent covers the study-guide event set and flags CLI-only events', () => {
  for (const event of ['preToolUse', 'postToolUse', 'sessionStart', 'agentStop', 'subagentStart']) {
    assert.ok(HookEvent.includes(event), `missing ${event}`);
  }
  assert.ok(!HookEvent.includes('preToolUseFailure'), 'preToolUseFailure is not an event');
  assert.ok(HookEvent.includes('postToolUseFailure'));
});

test('validateHookConfig accepts the committed hook configuration', () => {
  const config = JSON.parse(readFileSync(join(root, '.github/hooks/pre-tool-policy.json'), 'utf8'));
  const result = validateHookConfig(config);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});

test('validateHookConfig rejects version mismatches, unknown events, and empty hooks', () => {
  assert.equal(validateHookConfig(null).ok, false);
  assert.equal(validateHookConfig([]).ok, false);
  assert.equal(validateHookConfig({ version: 2, hooks: {} }).ok, false);
  assert.equal(validateHookConfig({ version: 1, hooks: [] }).ok, false);

  const unknown = validateHookConfig({ version: 1, hooks: { preToolUseTypo: [] } });
  assert.equal(unknown.ok, false);
  assert.match(unknown.errors[0], /Unknown hook event/);

  const badType = validateHookConfig({ version: 1, hooks: { preToolUse: [{ type: 'magic', bash: 'x' }] } });
  assert.equal(badType.ok, false);
});

test('validateHookConfig rejects powershell-only entries (cloud agent is Linux)', () => {
  const result = validateHookConfig({
    version: 1,
    hooks: { preToolUse: [{ type: 'command', powershell: 'C:\\hook.ps1' }] },
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /cloud agent/);

  const withBash = validateHookConfig({
    version: 1,
    hooks: { preToolUse: [{ type: 'command', powershell: 'C:\\hook.ps1', bash: 'hook.sh' }] },
  });
  assert.equal(withBash.ok, true);
});

test('validateHookConfig warns about CLI-only events and invalid matchers/timeouts', () => {
  const cliOnly = validateHookConfig({ version: 1, hooks: { permissionRequest: [{ type: 'command', bash: 'x' }] } });
  assert.equal(cliOnly.ok, true);
  assert.match(cliOnly.warnings.join(' '), /interactive CLI/);

  const badMatcher = validateHookConfig({
    version: 1,
    hooks: { preToolUse: [{ type: 'command', bash: 'x', matcher: '([' }] },
  });
  assert.equal(badMatcher.ok, false);

  const badTimeout = validateHookConfig({
    version: 1,
    hooks: { preToolUse: [{ type: 'command', bash: 'x', timeoutSec: -1 }] },
  });
  assert.equal(badTimeout.ok, false);
});

test('extractGitPush finds pushes and strips the correct refspecs', () => {
  assert.equal(extractGitPush('npm test'), null);
  assert.equal(extractGitPush('ls && git status'), null);

  const plain = extractGitPush('git push origin master');
  assert.deepEqual(plain.targets, ['master']);
  assert.equal(plain.forced, false);

  const branch = extractGitPush('git push -u origin feat/x');
  assert.deepEqual(branch.targets, ['feat/x']);

  const explicit = extractGitPush('git push origin HEAD:refs/heads/master');
  assert.deepEqual(explicit.targets, ['master']);

  const chained = extractGitPush('npm test && git push origin feat/x');
  assert.deepEqual(chained.targets, ['feat/x']);

  const forced = extractGitPush('git push --force origin feat/x');
  assert.equal(forced.forced, true);

  const bare = extractGitPush('git push');
  assert.deepEqual(bare.targets, []);
  assert.deepEqual(bare.refspecs, []);
});

test('evaluatePreToolUse denies direct pushes to protected refs', () => {
  for (const ref of ['master', 'main']) {
    const evaluation = evaluatePreToolUse({
      toolName: 'bash',
      toolArgs: { command: `git push origin ${ref}` },
    });
    assert.equal(evaluation.decision, HookDecision.DENY, `must deny ${ref}`);
    assert.equal(evaluation.rule, 'deny-push-to-protected-ref');
    assert.match(evaluation.reason, /pull request/i);
  }

  const explicit = evaluatePreToolUse({
    toolName: 'bash',
    toolArgs: { command: 'git push origin HEAD:refs/heads/master' },
  });
  assert.equal(explicit.decision, HookDecision.DENY);
  assert.equal(explicit.rule, 'deny-push-to-protected-ref');
});

test('evaluatePreToolUse denies pushes with no refspec (target unprovable)', () => {
  const evaluation = evaluatePreToolUse({ toolName: 'bash', toolArgs: { command: 'git push' } });
  assert.equal(evaluation.decision, HookDecision.DENY);
  assert.equal(evaluation.rule, 'deny-push-without-refspec');
  assert.match(evaluation.reason, /refspec/);
});

test('evaluatePreToolUse allows feature-branch pushes and non-push commands', () => {
  const feature = evaluatePreToolUse({
    toolName: 'bash',
    toolArgs: { command: 'git push -u origin feat/domain-6' },
  });
  assert.equal(feature.decision, HookDecision.ALLOW);
  assert.equal(feature.rule, null);
  assert.match(feature.reason, /ruleset still gates master/);

  const test = evaluatePreToolUse({ toolName: 'bash', toolArgs: { command: 'node --test scripts/*.test.mjs' } });
  assert.equal(test.decision, HookDecision.ALLOW);
  assert.equal(test.rule, null);
});

test('evaluatePreToolUse parses JSON-string toolArgs the way CLI hooks deliver them', () => {
  const evaluation = evaluatePreToolUse({
    toolName: 'bash',
    toolArgs: JSON.stringify({ command: 'git push origin main' }),
  });
  assert.equal(evaluation.decision, HookDecision.DENY);
  assert.equal(evaluation.rule, 'deny-push-to-protected-ref');

  const unparseable = evaluatePreToolUse({ toolName: 'bash', toolArgs: 'not json {' });
  assert.equal(unparseable.decision, HookDecision.ALLOW);
});

test('evaluatePreToolUse never emits "ask" (cloud agent would treat it as deny)', () => {
  const payloads = [
    { toolName: 'bash', toolArgs: { command: 'git push' } },
    { toolName: 'bash', toolArgs: { command: 'git push origin master' } },
    { toolName: 'bash', toolArgs: { command: 'git push origin feat/x' } },
    { toolName: 'view', toolArgs: {} },
    null,
    'garbage',
  ];
  for (const payload of payloads) {
    assert.notEqual(evaluatePreToolUse(payload).decision, HookDecision.ASK);
  }
});

test('evaluatePreToolUse ignores non-shell tools and fails open on broken input', () => {
  const read = evaluatePreToolUse({ toolName: 'view', toolArgs: { file_path: 'index.html' } });
  assert.equal(read.decision, HookDecision.ALLOW);
  assert.equal(read.rule, null);

  const broken = evaluatePreToolUse('not an object');
  assert.equal(broken.decision, HookDecision.ALLOW);
  assert.equal(broken.rule, 'fail-open');
});

test('renderPermissionDecision emits the exact preToolUse contract', () => {
  const evaluation = evaluatePreToolUse({ toolName: 'bash', toolArgs: { command: 'git push' } });
  const printed = JSON.parse(renderPermissionDecision(evaluation));
  assert.equal(printed.permissionDecision, HookDecision.DENY);
  assert.ok(printed.permissionDecisionReason.length > 0);
});

test('the committed hook shell scripts are syntactically valid bash and fail open', () => {
  // Pure text assertions: node --test should not depend on a shell being present.
  for (const script of ['pre-tool-policy.sh', 'post-tool-observe.sh']) {
    const body = readFileSync(join(root, '.github/hooks/scripts', script), 'utf8');
    assert.match(body, /^#!/, `${script} must have a shebang`);
    assert.match(body, /exit 0/, `${script} must exit 0 (hooks fail open)`);
    assert.doesNotMatch(body, /set -e\s*$/, `${script} must not use bare set -e`);
  }
  assert.match(
    readFileSync(join(root, '.github/hooks/scripts/pre-tool-policy.sh'), 'utf8'),
    /enforce-guardrail\.mjs/,
    'the pre-tool hook must delegate to the pure policy'
  );
});

test('selectControl maps every scenario from the study guide to a typed control', () => {
  assert.equal(CONTROL_SELECTION.length, 12);
  for (const row of CONTROL_SELECTION) {
    const found = selectControl(row.scenario);
    assert.ok(found, `no control for "${row.scenario}"`);
    assert.equal(found.control, row.control);
    assert.ok(
      [ControlType.PREVENTIVE, ControlType.DETECTIVE, ControlType.CORRECTIVE].includes(found.type),
      `bad type for ${row.scenario}`
    );
  }

  assert.equal(selectControl('PREVENT DIRECT MERGE').type, ControlType.PREVENTIVE);
  assert.equal(selectControl('detect hardcoded secret').type, ControlType.DETECTIVE);
  assert.equal(selectControl('compromised credential').type, ControlType.CORRECTIVE);
});

test('an unknown scenario returns null — never "no control needed"', () => {
  assert.equal(selectControl('stop the agent from deleting prod'), null);
  assert.equal(selectControl(42), null);
  assert.equal(selectControl('  prevent direct merge  ').type, ControlType.PREVENTIVE);
});

test('the canonical scenarios cover all three control families', () => {
  const families = new Set(CONTROL_SELECTION.map((row) => row.type));
  assert.deepEqual([...families].sort(), [ControlType.CORRECTIVE, ControlType.DETECTIVE, ControlType.PREVENTIVE]);
});
// --- Integration: the committed hook shell script drives the real pipeline. ---

import { execFileSync } from 'node:child_process';

function runHook(payload) {
  const stdout = execFileSync('bash', [join(root, '.github/hooks/scripts/pre-tool-policy.sh')], {
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    encoding: 'utf8',
  }).trim();
  return stdout ? JSON.parse(stdout) : null;
}

test('hook script denies a direct push to master end to end', () => {
  const decision = runHook({ toolName: 'bash', toolArgs: { command: 'git push origin master' } });
  assert.equal(decision.permissionDecision, HookDecision.DENY);
  assert.match(decision.permissionDecisionReason, /pull request/i);
});

test('hook script allows a feature-branch push end to end', () => {
  const decision = runHook({ toolName: 'bash', toolArgs: { command: 'git push -u origin feat/x' } });
  assert.equal(decision.permissionDecision, HookDecision.ALLOW);
});

test('hook script fails open (exit 0) on empty and garbage payloads', () => {
  for (const input of ['', 'not-json{{{']) {
    let stdout = '';
    let exited = 0;
    try {
      stdout = execFileSync('bash', [join(root, '.github/hooks/scripts/pre-tool-policy.sh')], {
        input,
        encoding: 'utf8',
      });
    } catch (error) {
      exited = error.status;
    }
    assert.equal(exited, 0, `hook must exit 0 for input ${JSON.stringify(input)}`);
    // Empty output means "default behaviour continues" (allow).
    assert.ok(!stdout.includes('"deny"'), `hook must not deny on ${JSON.stringify(input)}`);
  }
});
