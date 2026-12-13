/**
 * GH-600 Domain 5 consolidation CLI: reads the specialist handoff artifacts a
 * matrix job left on disk and writes one consolidated, durable verdict.
 *
 * `scripts/orchestration.mjs` stays pure (no fs, no process) — this file is the
 * only IO seam, exactly like Domain 4 keeps evaluation logic pure and lets the
 * composite action do the writing.
 *
 * Usage:
 *   node scripts/orchestrate.mjs                        # handoff/*.json -> report + summary
 *   node scripts/orchestrate.mjs --dir handoff --out orchestration/report.md
 *   node scripts/orchestrate.mjs --roles reviewer,auditor --task "review PR #42"
 *
 * Exit code: 0 when every configured role reported `passed`, 1 otherwise
 * (missing evidence fails loudly — a silently absent reviewer is not a pass).
 */
import { readdirSync, readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROLE_ORDER, consolidateHandoffs, renderConsolidationReport } from './orchestration.mjs';

function parseArgs(argv) {
  const args = { dir: 'handoff', out: 'orchestration/report.md', roles: ROLE_ORDER, task: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const [flag, inline] = argv[i].split('=');
    const value = inline ?? argv[i + 1];
    const consumed = inline === undefined && flag.startsWith('--') ? 1 : 0;
    switch (flag) {
      case '--dir':
        args.dir = value;
        i += consumed;
        break;
      case '--out':
        args.out = value;
        i += consumed;
        break;
      case '--task':
        args.task = value;
        i += consumed;
        break;
      case '--roles':
        args.roles = String(value)
          .split(',')
          .map((role) => role.trim())
          .filter(Boolean);
        i += consumed;
        break;
      default:
        break;
    }
  }
  return args;
}

function readHandoffs(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.endsWith('.json'))
    .sort()
    .map((entry) => {
      const raw = readFileSync(join(dir, entry), 'utf8');
      return JSON.parse(raw);
    });
}

const args = parseArgs(process.argv.slice(2));
const result = consolidateHandoffs(readHandoffs(args.dir), {
  roles: args.roles,
  task: args.task,
});
const report = renderConsolidationReport(result);

mkdirSync(dirname(args.out), { recursive: true });
writeFileSync(args.out, `${report}\n`);
console.log(report);

// Durable audit trail: written only when a runner provides the summary file, so
// local runs stay side-effect free apart from the report itself.
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
}

process.exit(result.ok ? 0 : 1);
