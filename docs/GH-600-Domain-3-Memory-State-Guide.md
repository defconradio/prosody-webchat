# GH-600 Domain 3: Manage Memory, State & Execution Guide

> **Target Profile:** `defconradio`
> **Standard:** GH-600: Developing in Agentic AI Systems — Domain 3 (Manage Memory, State, and Execution)
> **Applicable Repository:** `defconradio/prosody-webchat` (Node 22 + static client)
> **Reference:** [GH-600 Public Study Guide §4](https://gist.github.com/defconradio/e4941d7577cbd1e2a1b0ccf346515f74#4-domain-3-manage-memory-state-and-execution)

---

## 1. Core Philosophy: Continuity Without Hidden State

Domain 3 is about continuity: what the agent knows now, what persists, what can be resumed, and
how stale context is detected. The fail-safe default is durable, auditable GitHub artifacts rather
than hidden session context — and in a credential-bearing repository the rule is absolute:

> **Memory is not secret storage.** No XMPP app-password, Firebase token, Resend key, Turnstile
> secret, or Prosody admin token may appear in a checkpoint, artifact, summary, prompt, or comment.

| Rule | Meaning |
|---|---|
| Memory is not secret storage | Never put credentials, tokens, or PII into memory or state. |
| Session persistence ≠ Copilot Memory | Resumable execution and reusable facts are different stores. |
| Verify before you trust | Stale memory must be checked against the current branch/ref. |

---

## 2. Memory Types

| Type | Use | Lifetime |
|---|---|---|
| Short-term context | Current prompt/session | Ephemeral |
| Copilot Memory | Reusable repository facts and user preferences | Long-lived |
| Session state | Resumable agent execution | Until deleted |
| External durable state | PRs, issues, artifacts, logs, files, databases | Auditable, indefinite |

---

## 3. The Executable Slice

| Concern | Kotlin (apagar-org) | JavaScript (here) |
|---|---|---|
| Snapshot model | `SessionState` data class | `createSessionState()` |
| Write side of resume | `RecordSessionCheckpointUseCase` | `recordCheckpoint()` |
| Drift detection | `DetectContextDriftUseCase` | `detectContextDrift()` |
| Port | `SessionStateRepository` | `createInMemorySessionStateRepository()` |
| Tests | `shared/src/commonTest/.../SessionStateTest.kt` | `scripts/session-state.test.mjs` |

```bash
node --test scripts/session-state.test.mjs
node --check scripts/session-state.mjs
```

`detectContextDrift(captured, current)` compares branch, commit SHA and memory revision and returns
`{ driftDetected, reasons }`. Any reason set means: re-read files, re-check the ref, re-run
validation before continuing.

---

## 4. Copilot CLI Logs & Session State

Default root `~/.copilot/`:

| Path | Meaning |
|---|---|
| `~/.copilot/session-state/<id>/events.jsonl` | session events |
| `~/.copilot/session-store.db` | indexed session database |
| `~/.copilot/logs/process-{timestamp}-{pid}.log` | one process log |
| `~/.copilot/agents/`, `mcp-config.json`, `settings.json` | user config |

`COPILOT_HOME` relocates the config/state root; `COPILOT_CACHE_HOME` relocates the cache.

**Reading checklist:** count unique session ids and note reuse (reuse ⇒ resume) · find the resume
signal (`resume=true`, `--resume`, `--continue`, `/resume`) · confirm `ide=Visual Studio Code
connected` · confirm `mcp loaded ... servers=[...]` or an intentional `--disable-builtin-mcps` ·
record the tools used (`read`, `search`, `edit`, `execute`).

The full playbook ships as the skill
[`.github/skills/session-state-recovery/SKILL.md`](../.github/skills/session-state-recovery/SKILL.md).

---

## 5. SDK Session Persistence

A stable `sessionId` enables resume; snippets live in
[`docs/examples/sdk-session-persistence.md`](./examples/sdk-session-persistence.md).

- Provider / API keys are **not** persisted.
- In-memory tool state is **not** persisted.
- `disconnect()` keeps session data; `deleteSession()` permanently deletes it.

---

## 6. Context Drift

**Causes:** stale memory · old instructions · repository changed after task start · multiple agents
editing the same files · a missing handoff artifact · the wrong session resumed.

**Fixes:** re-read files · check the current branch/ref · store handoff notes in a PR/artifact ·
update instructions or memory · re-run tests/scans · use branch isolation.

In this repository the default branch is `main`, so always confirm *which* branch is checked out
before trusting a remembered convention — and re-run the **bridge** suite, not just the client
suite, because a stale view of `auth-bridge/` is exactly where credential bugs hide.

---

## 7. State Storage Choices

| Need | Store in |
|---|---|
| Continue same SDK/CLI session | session ID / session-state |
| Share a plan between workflow jobs | artifact or job output |
| Preserve a review decision | PR comment / review |
| Preserve a long-term repo convention | instructions or repository memory |
| Preserve an audit trail | PR / session / workflow / audit logs |

---

## 8. Repository Implementation Map

```text
prosody-webchat/
├── .github/
│   ├── instructions/state-persistence.instructions.md  # state/memory rules
│   ├── skills/session-state-recovery/SKILL.md          # recover/resume/validate
│   └── workflows/durable-state.yml                      # cross-job handoff artifact
├── docs/
│   ├── examples/sdk-session-persistence.md              # TS/Python resume snippets
│   └── GH-600-Domain-3-Memory-State-Guide.md            # this guide
└── scripts/
    ├── session-state.mjs                                # Domain 3 slice
    └── session-state.test.mjs                           # resume + drift tests
```

---

## 9. Validation

```bash
node --test scripts/session-state.test.mjs
node --check scripts/session-state.mjs
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/durable-state.yml'))"
```

Domain purity: `scripts/session-state.mjs` imports nothing — no `fs`, no `process`, no network — so
it runs identically on CI and locally.
