#!/usr/bin/env bash
# GH-600 Domain 6 — preToolUse guardrail.
#
# Reads the hook payload on stdin (JSON: toolName, toolArgs, cwd, sessionId),
# asks scripts/enforce-guardrail.mjs for the decision, and prints it:
#
#   {"permissionDecision":"deny","permissionDecisionReason":"..."}
#
# Policy (see scripts/guardrails.mjs):
#   - deny git push to a protected ref (main/master)     -> preventive control
#   - deny git push with no refspec (target unprovable)  -> preventive control
#   - everything else allows; hooks fail open on purpose — the branch ruleset
#     is the hard control, this hook only narrows the blast radius.
#
# Cloud agent notes: Linux only, cwd is /workspace when the repo is cloned,
# non-interactive — this script must never prompt and always exits 0.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../" && pwd)"

node "${REPO_ROOT}/scripts/enforce-guardrail.mjs" || true
exit 0
