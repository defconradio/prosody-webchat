---
applyTo: "{.github/hooks/**,.github/workflows/**,docs/ruleset*.md,docs/GH-600-Domain-6*,scripts/guardrails*.mjs,scripts/enforce-guardrail.mjs,auth-bridge/**,server/**}"
---
# Guardrails & Accountability Guidelines (GH-600 Domain 6)

- **Use layered controls, never one layer.** Instructions guide, tool lists limit, hooks intercept,
  workflows validate, rulesets enforce, audit logs record. A high-risk task (auth, provisioning,
  workflow edits, secret handling) needs at least two layers: one preventive, one detective.
- **Hooks fail open by design — rulesets are the hard control.** A `preToolUse` hook that errors,
  times out, or returns empty lets the tool run. Never claim "the hook prevents it"; claim "the
  ruleset prevents it, the hook narrows it". Any `preToolUse` hook in this repository exits 0 and
  prints `{"permissionDecision": "...", "permissionDecisionReason": "..."}` — an `ask` decision is
  forbidden here because a cloud agent treats it as `deny`.
- **Matchers are anchored.** `"bash"` matches exactly `bash`, never `bash2`. Invalid regex in a
  matcher must never crash the tool call — `matchesMatcher()` fails closed to "no match" instead.
- **`powershell`-only hooks are dead in the cloud agent.** Cloud hooks run Linux in `/workspace`;
  command hooks must provide `bash` or `command`. `validateHookConfig()` rejects powershell-only
  entries and flags `permissionRequest`/`notification` as CLI-only.
- **Never deny what you cannot prove; deny what you cannot prove *is safe*.** The push guardrail
  denies `git push` with no refspec (target unprovable) and any push whose refspec resolves to a
  protected ref (`main`/`master`) — with an actionable reason (open a PR), never a vague "blocked".
- **Protective controls are repo/platform files, not docs.** `docs/ruleset.json` must keep both
  required contexts (`quality-gate / quality-gate`, `analyze (javascript-typescript)`) and restrict `bypass_actors`
  to the maintainer/collaborator repository roles — admin (`5`), maintain (`2`), write (`4`) — so a
  maintainer can merge without waiting for the gate while read/triage users and bots cannot. Do not
  widen the bypass list to apps, teams, or bots, and do not weaken the required contexts to clear a
  gate. Platform-side (secret scanning + push protection, environment required reviewers) lives in
  GitHub settings — document and verify, do not simulate.
- **Credential controls are the sharpest edge here.** The Prosody admin token, Firebase service
  account, Resend key and Turnstile secret must never appear in a hook, workflow, artifact, report,
  or job summary — and the guardrail must deny, not merely warn, a push that would publish them.
- **Accountability needs a trail.** PR timeline, workflow logs/artifacts, check runs, session logs,
  and audit-log events are the evidence set; the postToolUse observer hook appends agent activity to
  `$GITHUB_STEP_SUMMARY` (CI) or `temp/agent-audit.log` (local) so the trail survives the session.
  Never write tokens, PII, or secrets into any of them.
- **Recovery is a control, not an incident.** Stalled agents recover through documented moves
  (view session, `@copilot` comment, unassign/reassign, "Approve and run workflows") — see
  `.github/skills/stalled-agent-recovery/SKILL.md`. Never force-merge, bypass, or disable a check to
  unstick an agent.
