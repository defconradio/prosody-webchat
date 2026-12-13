---
applyTo: "{.github/workflows/**,docs/**,scripts/**,auth-bridge/**}"
---
# Session State & Memory Persistence Guidelines (GH-600 Domain 3)

- **Never store secrets in memory or state:** no tokens, keys, passwords, or PII in session state,
  checkpoints, prompts, instructions, workflow artifacts, or comments. Memory is not secret storage.
  This stack's XMPP app-passwords, Firebase tokens, Resend keys and the Prosody admin token live
  only in `.env`, `secrets/`, and the container environment — never in any committed state,
  artifact, or job summary.
- **Separate memory kinds:** short-term context (current prompt), Copilot Memory (reusable facts and
  preferences), session state (resumable execution), and external durable state (PRs, issues,
  artifacts, logs) are distinct. Do not use one to do another's job.
- **Repository facts are branch-scoped:** verify remembered conventions against the current
  branch/ref before acting. Stale memory silently encodes the wrong convention — always confirm
  which branch is checked out (`main` is the default branch here).
- **Resume needs a stable `sessionId`:** persistence is keyed by session id
  (`sessionIdFor()` / `durable-state.yml`'s `session_id=`). Never mint a new id for a resumed run,
  or the previous state becomes unreachable.
- **Verify before you trust:** on resume compare captured branch, commit SHA and memory revision
  against the current world (`detectContextDrift()` in `scripts/session-state.mjs`) and re-read
  files, re-run validation when `driftDetected` is true.
- **Prefer durable, auditable handoffs:** when humans or other agents need continuity, put it in a
  PR description, issue comment, workflow artifact or job summary — never in hidden session context.
- **Resumable ≠ reusable:** session persistence and Copilot Memory are different stores; resuming a
  session does not restore in-memory tool state, so re-establish it explicitly.
- **Validation stays deterministic:** tests in `scripts/*.test.mjs` must stay deterministic (no wall
  clock or randomness — pass timestamps in), so CI and local runs agree.
- **The security suite is the real gate:** any change to `auth-bridge/**` must still pass
  `npm --prefix auth-bridge test` and the client suite
  `node --test scripts/converse-config.test.mjs` as described in
  `.github/copilot-instructions.md`.
