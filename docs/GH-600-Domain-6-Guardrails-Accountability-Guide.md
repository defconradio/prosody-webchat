# GH-600 Domain 6: Implement Guardrails & Accountability Guide

> **Target Profile:** `defconradio`
> **Standard:** GH-600: Developing in Agentic AI Systems — Domain 6 (Implement Guardrails and Accountability)
> **Applicable Repository:** `defconradio/prosody-webchat` (Prosody + auth-bridge + static Converse.js client)
> **Reference:** [GH-600 Public Study Guide §7](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74#7-domain-6-implement-guardrails-and-accountability)

Domain 1 planned, Domain 2 equipped, Domain 3 persisted, Domain 4 measured, Domain 5 coordinated.
**Domain 6 closes the loop: what stops an agent from doing something unacceptable, and what proves
afterwards who did what?**

---

## 1. Core Philosophy: Layers, Not Walls

| Layer | Question it answers | Artifact here |
|---|---|---|
| Instructions | *How should the agent behave?* | [copilot-instructions.md](../.github/copilot-instructions.md), path-scoped `*.instructions.md` |
| Tool lists | *What can the agent touch at all?* | `tools:` frontmatter (reviewers get `read`/`search` only) |
| Hooks | *Can this one action be intercepted?* | `.github/hooks/*.json` + the policy engine |
| Workflows | *Did the change pass validation?* | `evaluation.yml`, `codeql.yml` |
| Rulesets | *May this change reach `main`?* | [ruleset.json](./ruleset.json) |
| Audit logs | *Who did what, when?* | PR timeline, workflow logs, audit-log events |

**Policy vs. guidance:** instructions *guide*, tool lists *limit*, hooks *intercept*, workflows
*validate*, rulesets *enforce*, audit logs *record*. For high-risk tasks (auth, provisioning,
workflow edits, secret handling) use at least two layers.

---

## 2. Control Families

| Type | Purpose | Examples here |
|---|---|---|
| **Preventive** | Stop the bad action | ruleset + required reviews, least-privilege tools, `preToolUse` push guardrail, closed registration, internal-only services |
| **Detective** | Notice it happened | CodeQL, secret scanning, dependency review, postToolUse observer, audit logs |
| **Corrective** | Undo / recover | revert PR, rotate a secret, unassign/reassign an agent, re-run a session |

The canonical control-selection table is executable here:

```js
import { selectControl } from '../scripts/guardrails.mjs';
selectControl('prevent direct merge');   // { control: 'branch protection or ruleset', type: 'preventive' }
selectControl('detect hardcoded secret'); // { control: 'secret scanning/push protection', type: 'detective' }
selectControl('anything unknown');        // null → ask a human, never "no control needed"
```

---

## 3. GitHub as the Control Plane

- Issues define work · branches isolate changes · PRs review changes · checks validate changes.
- **Rulesets gate merge:** [`docs/ruleset.json`](./ruleset.json) requires `quality-gate / quality-gate`
  and `analyze (javascript-typescript)`, demands 1 approving review, dismisses stale reviews, requires last-push
  approval and review-thread resolution, and grants bypass only to the maintainer and collaborator
  repository roles (admin `5`, maintain `2`, write `4`).
- **Workflow approval is an accountability gate:** when Copilot (or any agent) pushes workflow
  changes, the run may wait for **"Approve and run workflows"**. That pause is a control working.
- **Audit-log events** answer "who deleted that artifact?" → `artifact.destroy`.

---

## 4. Hooks: Interception, Not Enforcement

Two families: **SDK hooks** (`onPreToolUse`, `onPostToolUse`) and **CLI/cloud hooks** (JSON files).
This repository uses the JSON family, discovered by CLI and cloud agent:

```text
.github/hooks/pre-tool-policy.json            # config: version, hooks, matchers, timeouts
.github/hooks/scripts/pre-tool-policy.sh      # preToolUse → decision JSON on stdout
.github/hooks/scripts/post-tool-observe.sh    # postToolUse → audit line
```

The shell wrapper is a thin delegate — the policy lives in `scripts/guardrails.mjs`, the IO seam in
`scripts/enforce-guardrail.mjs`. That keeps the policy testable and the hook trivial.

### The preToolUse contract

```json
{"permissionDecision": "deny", "permissionDecisionReason": "Open a pull request instead."}
```

| Decision | Meaning |
|---|---|
| `allow` | tool executes |
| `deny` | blocked; reason required |
| `ask` | CLI-only UX — **a cloud agent treats `ask` as `deny`**, so this repo never emits it |

`permissionRequest` is a different, CLI-only hook (uses `behavior`/`message`/`interrupt`) — it is
**not** the cloud-agent answer; `preToolUse` is.

### The four rules that make a hook correct

1. **Matchers are anchored regexes.** `"bash|powershell"` matches exactly those names — `bash2`
   never matches. `matchesMatcher()` wraps `^(?:...)$` and fails to "no match" on invalid regex.
2. **Linux in the cloud.** Hooks run in `/workspace`; a `powershell`-only entry never executes.
   `validateHookConfig()` **rejects** powershell-only command hooks.
3. **Fail open, on purpose.** Empty output → default behaviour; any error → allow with a reason.
   Hooks can break, so the ruleset stays the hard control. The scripts always `exit 0`.
4. **Match the tool names.** Hook `toolName` values are low-level: `view` = `read`, `grep`/`glob` =
   `search`, `edit`/`create` = `edit`, `bash` = `execute`, `task` = `agent`.

### What this repository's guardrail does

```text
preToolUse on bash|powershell
├─ git push → protected ref (main/master, incl. HEAD:refs/heads/main) → DENY "open a PR"
├─ git push with no refspec (target unprovable)                         → DENY "push explicitly"
├─ git push to a feature branch                                         → allow ("ruleset still gates main")
└─ anything else                                                        → allow
postToolUse on edit|create|bash
└─ append one audit line to $GITHUB_STEP_SUMMARY (CI) or temp/agent-audit.log (local)
```

### The stack-specific preventive controls

Beyond the GitHub-native layers, this repository has its own hard controls, because it hands out
credentials. They are listed in [`docs/ruleset.md`](./ruleset.md) §2 — closed registration,
constant-time admin-token comparison, internal-only services, hardened `auth-bridge` container,
backend-only Firestore collections, scoped CSP, one-shot passwords, generic reset responses, and a
checksum-verified pinned client bundle.

---

## 5. Stalled Agent Recovery (Corrective)

| Situation | Action |
|---|---|
| PR exists but no progress | **View session** |
| No response to PR comment | Comment `@copilot` |
| Cannot trigger response | Confirm write access |
| Issue-assigned work stuck | Unassign issue, then reassign Copilot |
| Stuck replying to comment | Repeat the comment |
| Workflows not running after a push | **Approve and run workflows** |

The full ladder — including the evidence reading ("Expected — waiting" means the check was *never
reported*, so fix the workflow, not the ruleset) and the hard **never** list (no force-merges, no
check disabling, no thread-resolution without fixes) — is the skill
[`.github/skills/stalled-agent-recovery/SKILL.md`](../.github/skills/stalled-agent-recovery/SKILL.md).

---

## 6. The Executable Slice

| Concern | JavaScript (here) |
|---|---|
| Hook decisions | `HookDecision`, `renderPermissionDecision()` |
| Config validation | `validateHookConfig()` |
| Matcher semantics | `matchesMatcher()` |
| Push guardrail | `extractGitPush()`, `evaluatePreToolUse()` |
| Control selection | `CONTROL_SELECTION`, `selectControl()` |
| IO seam | `scripts/enforce-guardrail.mjs` + committed hook scripts |

```js
import { evaluatePreToolUse, validateHookConfig, selectControl } from '../scripts/guardrails.mjs';

evaluatePreToolUse({ toolName: 'bash', toolArgs: { command: 'git push origin main' } })
  .decision;  // 'deny'
validateHookConfig(config).ok;    // false if powershell-only, bad matcher, wrong version…
selectControl('restrict MCP servers').type; // 'preventive'
```

---

## 7. Repository Implementation Map

```text
prosody-webchat/
├── .github/
│   ├── hooks/pre-tool-policy.json              # v1 config: preToolUse + postToolUse
│   ├── hooks/scripts/pre-tool-policy.sh        # decision JSON on stdout (always exits 0)
│   ├── hooks/scripts/post-tool-observe.sh      # detective audit line
│   ├── instructions/guardrails-accountability.instructions.md
│   ├── skills/stalled-agent-recovery/SKILL.md
│   └── workflows/                              # detective layer
├── docs/
│   ├── ruleset.json                            # required checks + bypass roles
│   ├── ruleset.md                              # control inventory + platform checklist
│   ├── ruleset-api.md / ruleset-ui.md          # how to activate/verify the ruleset
│   └── GH-600-Domain-6-Guardrails-Accountability-Guide.md  # this guide
└── scripts/
    ├── guardrails.mjs                          # pure: policy, validation, control selection
    ├── guardrails.test.mjs                     # deterministic tests incl. shell integration
    └── enforce-guardrail.mjs                   # IO seam: stdin → permissionDecision
```

---

## 8. What Cannot Live in This Repository

| Control | Where it actually lives |
|---|---|
| Secret scanning + push protection | Settings → Code security |
| Environment required reviewers | Settings → Environments |
| Audit-log events (`artifact.destroy`, `git.push`) | Org/enterprise audit log |
| "Approve and run workflows" | Repository Actions settings |
| MCP registry / egress allowlist | Org policy / firewall |

Document and verify these in [`docs/ruleset.md`](./ruleset.md) §3 — do not simulate them.
