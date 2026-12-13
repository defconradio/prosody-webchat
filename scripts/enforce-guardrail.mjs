/**
 * GH-600 Domain 6 hook entry point: reads a `preToolUse` payload from stdin (or
 * a file via --file), evaluates it with scripts/guardrails.mjs, and prints the
 * permission-decision JSON the hook runner expects on stdout.
 *
 * Usage:
 *   echo '{"toolName":"bash","toolArgs":{"command":"git push origin main"}}' \
 *     | node scripts/enforce-guardrail.mjs
 *   node scripts/enforce-guardrail.mjs --file payload.json
 *
 * Exit code is always 0 for allow/deny (the decision travels on stdout); a
 * non-zero exit only means the payload could not be read at all, which the hook
 * runner treats as "no output → default behaviour continues" (hooks fail open).
 */
import { readFileSync } from 'node:fs';
import { evaluatePreToolUse, renderPermissionDecision, validateHookConfig } from './guardrails.mjs';

function readPayload() {
  const argv = process.argv.slice(2);
  const fileIndex = argv.indexOf('--file');
  if (fileIndex !== -1 && argv[fileIndex + 1]) {
    return readFileSync(argv[fileIndex + 1], 'utf8');
  }
  if (argv.includes('--check-config')) {
    const configPath = argv[argv.indexOf('--check-config') + 1];
    const config = JSON.parse(readFileSync(configPath, 'utf8'));
    const result = validateHookConfig(config);
    for (const error of result.errors) console.error(`error: ${error}`);
    for (const warning of result.warnings) console.error(`warning: ${warning}`);
    console.log(result.ok ? `OK ${configPath}` : `INVALID ${configPath} (${result.errors.length} error(s))`);
    process.exit(result.ok ? 0 : 1);
  }
  return readFileSync(0, 'utf8');
}

let raw;
try {
  raw = readPayload();
} catch (error) {
  // Fail open: no readable payload → no decision → default behaviour continues.
  console.error(`guardrail hook could not read payload: ${error.message}`);
  process.exit(0);
}

let payload = {};
try {
  payload = raw.trim() ? JSON.parse(raw) : {};
} catch (error) {
  console.error(`guardrail hook received non-JSON payload: ${error.message}`);
  process.exit(0);
}

console.log(renderPermissionDecision(evaluatePreToolUse(payload)));