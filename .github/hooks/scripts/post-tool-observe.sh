#!/usr/bin/env bash
# GH-600 Domain 6 — postToolUse observer (detective control).
#
# Records a one-line audit trail for edits, file creations, and shell commands
# after they succeed, so a later reviewer can answer "what did the agent touch?"
# without digging through session logs first.
#
#   CI:  appends to $GITHUB_STEP_SUMMARY (durable, reviewable)
#   local: appends a JSON line to temp/agent-audit.log (gitignored)
#
# Never fails the tool call — a detective hook that breaks the tool it watches
# would be a preventive hook wearing a costume.
set -uo pipefail

TOOL_NAME="$(node -e '
  let raw = ""; process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    try { const p = JSON.parse(raw || "{}"); process.stdout.write(String(p.toolName || "unknown")); }
    catch { process.stdout.write("unknown"); }
  });
' 2>/dev/null || echo "unknown")"

SUMMARY="$(node -e '
  let raw = ""; process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    try {
      const p = JSON.parse(raw || "{}");
      const args = typeof p.toolArgs === "string" ? JSON.parse(p.toolArgs) : (p.toolArgs || {});
      const detail = args.command || args.file_path || args.path || "(no detail)";
      process.stdout.write(JSON.stringify({ tool: p.toolName, detail, cwd: p.cwd }));
    } catch { process.stdout.write(JSON.stringify({ tool: "unknown" })); }
  });
' 2>/dev/null || echo '{"tool":"unknown"}')"

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  printf '### agent activity (postToolUse)\n\n```json\n%s\n```\n' "$SUMMARY" >> "$GITHUB_STEP_SUMMARY"
else
  mkdir -p temp
  printf '{"tool":"%s","detail":%s}\n' "$TOOL_NAME" "$SUMMARY" >> temp/agent-audit.log
fi

exit 0
