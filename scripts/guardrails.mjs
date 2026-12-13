/**
 * GH-600 Domain 6 domain slice: guardrail policies, hook configuration
 * validation, and control selection.
 *
 * Pure functions — no fs, no process, no network. The IO seam is
 * `scripts/enforce-guardrail.mjs` (payload on stdin, decision on stdout), which
 * is what `.github/hooks/scripts/pre-tool-policy.sh` calls.
 *
 * Rules encoded here (see .github/instructions/guardrails-accountability.instructions.md):
 *   - Hooks intercept, they do not enforce: a preToolUse deny stops one tool
 *     call, but hooks fail open — the branch ruleset is the hard control.
 *   - Deny the unprovable: a push whose target cannot be proven non-protected
 *     (no refspec) is denied with an actionable reason, never guessed at.
 *   - `ask` is CLI-only UX; a cloud agent treats it as deny, so this repository's
 *     policy never emits `ask`.
 *   - Instructions guide, workflows validate, rulesets enforce, audit logs
 *     record — one layer per failure mode, never one layer for all of them.
 */

/** Preventive, detective, and corrective control families (study guide §7). */
export const ControlType = Object.freeze({
  PREVENTIVE: 'preventive',
  DETECTIVE: 'detective',
  CORRECTIVE: 'corrective',
});

/** Valid `preToolUse` permission decisions. */
export const HookDecision = Object.freeze({
  ALLOW: 'allow',
  DENY: 'deny',
  ASK: 'ask',
});

/** The supported hook events (study guide hook-event table). */
export const HookEvent = Object.freeze([
  'sessionStart',
  'sessionEnd',
  'userPromptSubmitted',
  'preToolUse',
  'postToolUse',
  'postToolUseFailure',
  'agentStop',
  'permissionRequest',
  'notification',
  'subagentStart',
  'subagentStop',
  'errorOccurred',
]);

/** Events that only exist in the interactive CLI, not the cloud agent. */
export const CLI_ONLY_EVENTS = Object.freeze(['permissionRequest', 'notification']);

/** Branches protected by docs/ruleset.json — never a direct-push target. */
export const PROTECTED_REFS = Object.freeze(['master', 'main']);

/** Hook `toolName` (low-level) -> custom-agent `tools` capability. */
export const TOOL_NAME_MAP = Object.freeze({
  view: 'read',
  grep: 'search',
  glob: 'search',
  edit: 'edit',
  create: 'edit',
  bash: 'execute',
  powershell: 'execute',
  task: 'agent',
  web_fetch: 'web',
  ask_user: 'user interaction',
});

/** Shell tool names a push policy applies to (cloud agent is Linux: bash). */
export const SHELL_TOOL_NAMES = Object.freeze(['bash', 'powershell']);

/**
 * Evaluates a `matcher` with anchored full-match semantics: the regex is
 * wrapped so only an exact whole-string match counts (`"bash"` does not match
 * `bash2`, `"bash|powershell"` matches exactly those two names).
 *
 * @param {string} matcher
 * @param {string} value
 * @returns {boolean}
 */
export function matchesMatcher(matcher, value) {
  if (typeof matcher !== 'string' || typeof value !== 'string') return false;
  try {
    return new RegExp(`^(?:${matcher})$`).test(value);
  } catch {
    // Invalid matcher never matches — a guardrail must not crash the tool call.
    return false;
  }
}

/**
 * Validates a hook configuration file (`.github/hooks/*.json`).
 * Returns { ok, errors, warnings } — errors fail CI, warnings inform.
 *
 * @param {unknown} config
 */
export function validateHookConfig(config) {
  const errors = [];
  const warnings = [];

  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    return { ok: false, errors: ['Hook config must be a JSON object'], warnings };
  }
  if (config.version !== 1) {
    errors.push(`Hook config "version" must be 1 (got ${JSON.stringify(config.version)})`);
  }
  if (config.hooks === null || typeof config.hooks !== 'object' || Array.isArray(config.hooks)) {
    errors.push('Hook config must contain a "hooks" object');
    return { ok: false, errors, warnings };
  }

  for (const [event, entries] of Object.entries(config.hooks)) {
    if (!HookEvent.includes(event)) {
      errors.push(`Unknown hook event "${event}"`);
      continue;
    }
    if (CLI_ONLY_EVENTS.includes(event)) {
      warnings.push(
        `"${event}" runs only in the interactive CLI; the cloud agent treats "ask" as "deny". ` +
        'Use preToolUse for cloud-agent permission decisions.'
      );
    }
    if (!Array.isArray(entries)) {
      errors.push(`"${event}" must be an array of hook entries`);
      continue;
    }
    if (entries.length === 0) {
      warnings.push(`"${event}" has no entries`);
    }

    entries.forEach((entry, index) => {
      const at = `${event}[${index}]`;
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`${at}: entry must be an object`);
        return;
      }
      const type = entry.type ?? 'command';
      if (!['command', 'http', 'prompt'].includes(type)) {
        errors.push(`${at}: unknown type "${type}"`);
        return;
      }

      if (type === 'command') {
        const hasShell = Boolean(entry.bash || entry.command);
        if (!hasShell && entry.powershell) {
          // Cloud agent runs Linux; a powershell-only entry never executes there.
          errors.push(
            `${at}: powershell-only entry cannot run on the cloud agent ` +
            '(Linux, /workspace) — provide "bash" or "command"'
          );
        } else if (!hasShell) {
          errors.push(`${at}: command hook needs a "bash" or "command" field`);
        }
      }

      if (entry.timeoutSec !== undefined) {
        if (typeof entry.timeoutSec !== 'number' || !Number.isFinite(entry.timeoutSec) || entry.timeoutSec <= 0) {
          errors.push(`${at}: timeoutSec must be a positive number (default 30)`);
        }
      }

      if (entry.matcher !== undefined) {
        if (typeof entry.matcher !== 'string') {
          errors.push(`${at}: matcher must be a string regex`);
        } else {
          try {
            new RegExp(`^(?:${entry.matcher})$`);
          } catch {
            errors.push(`${at}: matcher "${entry.matcher}" is not a valid regular expression`);
          }
        }
      }

      if (entry.env !== undefined && (typeof entry.env !== 'object' || entry.env === null || Array.isArray(entry.env))) {
        errors.push(`${at}: env must be an object`);
      }
    });
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Extracts the push facts from a shell command line.
 * Returns null when the command contains no `git push`.
 *
 * @param {string} command
 * @returns {null | {targets: string[], refspecs: string[], forced: boolean}}
 */
export function extractGitPush(command) {
  if (typeof command !== 'string') return null;
  const tokens = command.split(/\s+/).filter(Boolean);
  const start = tokens.findIndex((token, i) => token === 'git' && tokens[i + 1] === 'push');
  if (start === -1) return null;

  // Take tokens after `git push` up to the next shell operator, so chained
  // commands (`npm test && git push origin master`) are attributed correctly.
  const stop = tokens.findIndex(
    (token, i) => i > start + 1 && ['&&', '||', ';', '|', '>', '<'].includes(token)
  );
  const args = tokens.slice(start + 2, stop === -1 ? tokens.length : stop);

  const strip = (value) => value.replace(/^['"]|['"]$/g, '');
  const forced = args.some((arg) => arg === '--force' || arg === '--force-with-lease' || /^-[^-]*f/.test(arg));
  const positional = args.filter((arg) => !arg.startsWith('-')).map(strip);

  // Positional order: [remote, refspec...]. A leading `--flag=value` is already
  // filtered; everything after the remote is a refspec (or a bare ref).
  const refspecs = positional.slice(1);
  const targets = refspecs.map((spec) => {
    const ref = spec.includes(':') ? spec.split(':').pop() : spec;
    return ref.replace(/^refs\/heads\//, '');
  });

  return { targets, refspecs, forced };
}

/**
 * Deterministic Domain 6 push guardrail. The first matching rule decides; when
 * no rule matches, the policy allows (hooks fail open by design — the branch
 * ruleset is the hard control).
 *
 * @param {{toolName?: string, toolArgs?: unknown, cwd?: string, sessionId?: string}} payload
 * @returns {{decision: string, reason: string, rule: string | null}}
 */
export function evaluatePreToolUse(payload) {
  try {
    if (payload === null || typeof payload !== 'object') {
      return { decision: HookDecision.ALLOW, reason: 'Unrecognized hook payload — defaulting to allow.', rule: 'fail-open' };
    }
    const toolName = typeof payload.toolName === 'string' ? payload.toolName : '';
    if (!SHELL_TOOL_NAMES.includes(toolName)) {
      return { decision: HookDecision.ALLOW, reason: `Tool "${toolName}" is not a shell tool — no push policy applies.`, rule: null };
    }

    // toolArgs may be an object or the JSON string a CLI hook receives.
    let args = payload.toolArgs;
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args);
      } catch {
        args = {};
      }
    }
    const command = args && typeof args === 'object' && typeof args.command === 'string' ? args.command : '';
    if (!command) {
      return { decision: HookDecision.ALLOW, reason: 'No command in tool args — nothing to police.', rule: null };
    }

    const push = extractGitPush(command);
    if (!push) {
      return { decision: HookDecision.ALLOW, reason: 'No git push in command.', rule: null };
    }

    const protectedTarget = push.targets.find((target) => PROTECTED_REFS.includes(target));
    if (protectedTarget) {
      return {
        decision: HookDecision.DENY,
        reason:
          `Direct push to protected branch '${protectedTarget}' is blocked by policy. ` +
          'Push a feature branch and open a pull request instead (the branch ruleset gates master either way).',
        rule: 'deny-push-to-protected-ref',
      };
    }

    if (push.refspecs.length === 0) {
      return {
        decision: HookDecision.DENY,
        reason:
          'git push without a refspec cannot prove the target is not a protected branch. ' +
          'Push explicitly: git push -u origin <branch>.',
        rule: 'deny-push-without-refspec',
      };
    }

    return {
      decision: HookDecision.ALLOW,
      reason: `Feature-branch push to '${push.targets.join(', ')}' allowed; the ruleset still gates master.`,
      rule: null,
    };
  } catch (error) {
    // Fail open with a reason rather than breaking the tool call — hooks are
    // defence in depth, not the primary control.
    return {
      decision: HookDecision.ALLOW,
      reason: `Guardrail hook failed open (${error instanceof Error ? error.message : String(error)}).`,
      rule: 'fail-open',
    };
  }
}

/** Serializes a decision the way preToolUse hooks must print it to stdout. */
export function renderPermissionDecision(evaluation) {
  return JSON.stringify({
    permissionDecision: evaluation.decision,
    permissionDecisionReason: evaluation.reason,
  });
}

/**
 * Domain 6 control-selection table: which control actually enforces the
 * outcome. The first ten rows are the study guide's canonical set; the last two
 * cover the corrective family.
 */
export const CONTROL_SELECTION = Object.freeze([
  { scenario: 'prevent direct merge', control: 'branch protection or ruleset', type: ControlType.PREVENTIVE },
  { scenario: 'require human deploy approval', control: 'environment required reviewer', type: ControlType.PREVENTIVE },
  { scenario: 'prevent direct shell push', control: 'deny tool or pre-tool hook plus branch protection', type: ControlType.PREVENTIVE },
  { scenario: 'restrict MCP servers', control: 'MCP registry/allowlist', type: ControlType.PREVENTIVE },
  { scenario: 'restrict network egress', control: 'firewall allowlist', type: ControlType.PREVENTIVE },
  { scenario: 'detect hardcoded secret', control: 'secret scanning/push protection', type: ControlType.DETECTIVE },
  { scenario: 'detect vulnerable code', control: 'CodeQL/code scanning', type: ControlType.DETECTIVE },
  { scenario: 'review dependency changes', control: 'dependency review', type: ControlType.DETECTIVE },
  { scenario: 'know who deleted artifact', control: 'audit log event artifact.destroy', type: ControlType.DETECTIVE },
  { scenario: 'know what agent did', control: 'session logs and PR timeline', type: ControlType.DETECTIVE },
  { scenario: 'recover a stalled agent', control: 'reassign the issue or re-run the Copilot session', type: ControlType.CORRECTIVE },
  { scenario: 'compromised credential', control: 'rotate the secret and revoke the session', type: ControlType.CORRECTIVE },
]);

/**
 * Looks up the control for a scenario (case-insensitive, exact phrase).
 * Returns null when the scenario is unknown — callers must treat that as
 * "ask a human", never as "no control needed".
 *
 * @param {string} scenario
 */
export function selectControl(scenario) {
  if (typeof scenario !== 'string') return null;
  const needle = scenario.trim().toLowerCase();
  return CONTROL_SELECTION.find((row) => row.scenario.toLowerCase() === needle) ?? null;
}