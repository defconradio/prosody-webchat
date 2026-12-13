# GH-600 Domain 2: Tool Use & Environment Interaction Guide

> **Target Profile:** `defconradio`
> **Standard:** GH-600: Developing in Agentic AI Systems — Domain 2 (Implement Tool Use and Environment Interaction)
> **Applicable Repository:** `defconradio/prosody-webchat` (Node 22 + static client)
> **Reference:** [GH-600 Public Study Guide §3](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74#3-domain-2-implement-tool-use-and-environment-interaction)

---

## 1. Core Principles

- **Custom agent specialization** — split agent roles into least-privilege profiles instead of one
  generic, all-powerful agent.
- **Environment determinism** — the cloud agent runs in an ephemeral Linux VM with no local caches.
  The toolchain (Node 22, the auth-bridge dependency tree, the pinned Converse.js bundle) must be
  warmed deterministically by `copilot-setup-steps.yml`.
- **Durable skills** — recurring routines (triage, recovery, handoff) ship as versioned,
  testable repository assets, not chat instructions.
- **Secure MCP** — least-privilege tool exposure and `COPILOT_MCP_` credential hygiene.

---

## 2. Customization File Inventory

| Path | Purpose | Present here |
|---|---|---|
| `.github/copilot-instructions.md` | Repository-wide instructions | ✅ |
| `.github/instructions/*.instructions.md` | Path-specific instructions | ✅ (4) |
| `.github/agents/*.agent.md` | Custom agent profiles | ✅ (3) |
| `.github/skills/<skill>/SKILL.md` | Agent skills (cross-surface, auto-loaded) | ✅ (4) |
| `.github/hooks/*.json` | CLI/cloud-agent hooks | ✅ |
| `.github/workflows/copilot-setup-steps.yml` | Cloud-agent environment setup | ✅ |
| `.github/mcp.json` | MCP config for the cloud agent | ✅ |
| `.github/prompts/*.prompt.md` | Prompt files — **IDE-only** | ❌ deliberately not used |

> **Trap:** prompt files are manual and IDE-only — they do not run on GitHub.com or in the CLI.
> Skills are the cross-surface reuse format. This repository ships skills, not prompt files.

---

## 3. Custom Agent Profiles

### `.github/agents/auth-reviewer.agent.md` — read-only credential reviewer

```markdown
---
name: auth-reviewer
description: Reviews the chat client and the auth bridge for credential-handling, session, and input-validation regressions without modifying code.
tools:
  - read
  - search
---
```

Least privilege: `read` + `search` only. No `edit` (it reports), no `execute` (it must not run
anything), no `agent` (it is a leaf worker).

### `.github/agents/repo-auditor.agent.md` — read-only policy auditor

Same tool posture. It audits `.github/workflows/**`, `docker-compose*.yml`, `server/Caddyfile` and
`firestore.rules` for least privilege and for internal services being published to the host.

### `.github/agents/coordination-orchestrator.agent.md` — coordinator

```markdown
---
name: coordination-orchestrator
description: Plans multi-agent work, assigns disjoint file ownership, and consolidates specialist handoffs into one verdict.
tools:
  - read
  - search
  - agent
---
```

`agent` is the only extra capability: it invokes the specialists. It has no `edit` and no
`execute` — it plans and consolidates, it does not implement.

### Frontmatter rules and traps

| Key | Meaning | Trap |
|---|---|---|
| `description` | **Required** purpose description | `name` is optional — `description` is the required field |
| `name` | Optional display name | Defaults to the filename |
| `tools` | Available tools | **Omitted ⇒ all tools enabled.** `tools: []` disables all |
| `mcp-servers` | MCP config in YAML form | Ignored by IDE agent profiles |
| `disable-model-invocation` | Prevents inferred invocation (cloud) | Replaces the retired `infer` |
| `user-invocable` | Whether users can invoke it directly | Replaces the retired `infer` |
| `target` | Surface (`github-copilot`, `vscode`) | Not used by the CLI/cloud agent here |

---

## 4. Tool Meanings

| Tool | Meaning | Use when | Used in this repo |
|---|---|---|---|
| `read` | Read file contents | The agent must inspect files | all three agents |
| `search` | **Repository** file/text search | The agent must find code/files | all three agents |
| `edit` | Edit/write files | The agent must modify files | *no agent has it* — implementers are ad-hoc |
| `execute` | Run shell commands | The agent must run tests/scripts | verifier only (Domain 5) |
| `agent` | Invoke another custom agent | The agent coordinates subagents | orchestrator only |
| `web` | Fetch URLs / web search | — | not granted (cloud agent limitation) |

**Traps:** `search` is repository search, not internet search. `web` is separate. Add `edit` only
when changes are required. `tools: ["*"]` is too broad unless the scenario is explicitly trusted.

---

## 5. MCP

### The distinction

| Surface | Key |
|---|---|
| Custom agent YAML | `mcp-servers` |
| MCP JSON config | `mcpServers` |

This repository ships `.github/mcp.json` with a single **local** GitHub server:

```json
{
  "mcpServers": {
    "github": {
      "type": "local",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "tools": ["get_file_contents", "list_issues", "..."],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "$COPILOT_MCP_GITHUB_TOKEN"
      }
    }
  }
}
```

- Top-level `command` + `args` ⇒ **local** transport (starts a subprocess).
- Top-level `url` ⇒ remote transport: `http` (modern) or `sse` (legacy).
- A URL *inside* `args` with `command: npx` is still a **local bridge**, not remote.
- Tool naming: `server/tool` exposes one tool; `server/*` exposes all tools of that server.
- For the Copilot cloud agent, secret names must start with `COPILOT_MCP_` — hence
  `COPILOT_MCP_GITHUB_TOKEN`.

---

## 6. Cloud-Agent Setup

`.github/workflows/copilot-setup-steps.yml` — the job name **must** be `copilot-setup-steps`.

```yaml
jobs:
  copilot-setup-steps:
    runs-on: ubuntu-latest
    permissions:
      contents: read
```

It warms exactly what this repository needs: Node 22, `npm ci` for the locked auth-bridge tree, and
the checksum-verified Converse.js bundle from `scripts/fetch-converse.sh`.

**Setup steps are not a `copilot -p` workflow.** They prepare the environment. A workflow that
installs the CLI and runs `copilot -p` is separate CI automation — this repository keeps the
coordination workflow token-free and deterministic on purpose (see the Domain 5 guide).

---

## 7. Copilot CLI Reference

| Command | Meaning |
|---|---|
| `copilot -p "..."` | Programmatic prompt |
| `--agent=NAME` | Use a custom agent |
| `--allow-tool` / `--deny-tool` | Tool patterns |
| `--no-ask-user` | Prevent interactive questions — **mandatory in CI** |
| `--resume` / `--continue` | Resume a named / the latest session |
| `/delegate` | Hand off to the cloud agent |
| `/fleet` | Parallel subagent decomposition |
| `/plan`, `/review`, `/pr` | Plan, review, PR workflow |

---

## 8. Validation

```bash
node scripts/enforce-guardrail.mjs --check-config .github/hooks/pre-tool-policy.json
python3 -c "import yaml,glob; [yaml.safe_load(open(f)) for f in glob.glob('.github/workflows/*.yml')+['.github/actions/evaluate/action.yml','.github/dependabot.yml']]"
python3 -c "import json; json.load(open('.github/mcp.json'))"
```

---

## 9. Self-Check

- What is the required field in custom-agent YAML?
- What does `search` mean?
- Which tool allows sub-agent invocation?
- Where does `mcp-servers` go, and how does it differ from `mcpServers`?
- What file configures cloud-agent setup, and what must its job be named?
- Why use `--no-ask-user` in CI?
