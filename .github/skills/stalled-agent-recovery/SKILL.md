---
name: stalled-agent-recovery
description: Recovers stalled Copilot sessions, PRs and workflows through documented corrective controls — never by bypassing checks.
---
# Stalled Agent Recovery (GH-600 Domain 6)

Use this playbook when an agent, PR, or workflow stops making progress. Every step here is a
**corrective control** that keeps accountability intact — the escalation ladder stops before anything
that would bypass a review or check.

## 1. Identify the stall

| Symptom | First move |
|---|---|
| PR exists but no progress | **View session** on the PR |
| Copilot not responding to a PR comment | Comment `@copilot` on an open PR assigned to Copilot |
| User cannot trigger a response | Confirm the actor has write access to the repository |
| Issue-assigned work stuck | Unassign the issue, then reassign Copilot |
| Stuck replying to a comment | Repeat the comment (the second one usually wakes it) |
| Workflows not running after a Copilot push | **Approve and run workflows** |

## 2. Read the evidence before acting

- PR timeline: commits, check runs, review threads — what actually happened?
- Workflow run: annotations first. `Invalid workflow file` means the run died *before* starting
  (a startup failure, often a reusable-workflow permission problem), not that checks are missing.
- Session/CLI logs (`~/.copilot/session-state/`, `~/.copilot/logs/`): last tool call, errors, MCP load.
- Check statuses: "Expected — Waiting for status to be reported" means a required check was never
  created. Find the workflow that should report it and fix *that workflow*.

## 3. Escalate correctly

1. Nudge in place (`@copilot`, repeat the comment).
2. Restart the session — resume with the same `sessionId` so context is not lost (Domain 3).
3. Reassign the issue to a fresh agent run with an explicit, bounded prompt.
4. Narrow autonomy: fewer tools (`tools:` frontmatter), path-scoped instructions.
5. Human takes over: close the run, do the change manually through the normal PR flow.

## 4. Never

- Force-merge, or widen `bypass_actors` in `docs/ruleset.json` beyond the
  maintainer/collaborator roles (admin `5`, maintain `2`, write `4`) — for example
  by adding yourself, a bot, or an app.
- Disable, skip, or rename a required check to clear a block.
- Resolve blocking review threads without the actual fix.
- Leave a suspected credential exposure un-rotated — revoke the secret first, then re-assign the
  affected work. For this stack that means rotating the Prosody admin token, the Resend key, the
  Turnstile secret, or the Firebase service account key, and re-provisioning affected accounts.

## 5. Record it

Comment on the PR what stalled, which corrective control was used, and the outcome. The PR timeline
is the accountability artifact: the action plus its record is what makes recovery auditable.
