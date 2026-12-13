# Activating the quality gate (REST API)

`docs/ruleset.json` is the request body for `POST /repos/{owner}/{repo}/rulesets`.
Use this if you would rather script it than click through the UI (for the UI, see
`docs/ruleset-ui.md`).

The exact status-check names are **`quality-gate / quality-gate`** and
**`analyze (javascript-typescript)`** — they must match the `name:` of the job in
`.github/workflows/evaluation.yml` (which calls the reusable `quality-gate.yml`) and the matrix job
name in `.github/workflows/codeql.yml`.

> **How a context string is built.** GitHub reports a reusable-workflow call as
> `<caller job name> / <called job name>` — here `quality-gate / quality-gate`, because
> `.github/workflows/evaluation.yml` has a job named `quality-gate` that calls the reusable
> workflow whose job is also named `quality-gate`. A **matrix** job appends its matrix values, so
> the CodeQL job named `analyze` with `language: [javascript-typescript]` reports as
> `analyze (javascript-typescript)` — **not** `codeql / analyze`. Verify with:
>
> ```bash
> curl -sS -H "Authorization: Bearer $GITHUB_TOKEN" \
>   -H "Accept: application/vnd.github+json" \
>   "https://api.github.com/repos/defconradio/prosody-webchat/commits/<sha>/check-runs" \
>   | python3 -c "import json,sys; [print(repr(c['name'])) for c in json.load(sys.stdin)['check_runs']]"
> ```

---

## Prerequisite

The workflows must exist on `main` and have run green at least once, otherwise GitHub has never seen
a check with that name and the required check will sit in "Expected — waiting for status" and block
every PR permanently.

For `analyze (javascript-typescript)` that means: push the CodeQL workflow, let it complete one
scan, then activate the ruleset.

---

## Create the ruleset

```bash
# a token with the "Administration: read and write" repository permission
export GITHUB_TOKEN=ghp_xxxxxxxxxxxxxxxx

curl -sS -X POST \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  https://api.github.com/repos/defconradio/prosody-webchat/rulesets \
  -d @docs/ruleset.json | python3 -m json.tool
```

The response contains an `id`. Note it — you need it to change or remove the ruleset.

---

## Inspect / verify

```bash
# list all rulesets, showing id + enforcement
curl -sS -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat/rulesets \
  | python3 -c 'import json,sys; [print(r["id"], r["enforcement"], r["name"]) for r in json.load(sys.stdin)]'

# the rules that actually apply to main right now
curl -sS -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat/rules/branches/main \
  | python3 -m json.tool
```

`GET /rules/branches/main` is the real test: it only returns rules from `active` rulesets, so if
`required_status_checks` is missing there, the ruleset is not in force.

---

## Update

```bash
curl -sS -X PUT \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat/rulesets/<ID> \
  -d @docs/ruleset.json
```

---

## Disable without deleting

```bash
curl -sS -X PUT \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat/rulesets/<ID> \
  -d '{"enforcement":"disabled"}'
```

---

## Delete

```bash
curl -sS -X DELETE \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/defconradio/prosody-webchat/rulesets/<ID>
```

---

## Field notes

| Field | Value here | Why |
|---|---|---|
| `target` | `branch` | Branch rulesets, not tag/push. |
| `enforcement` | `active` | `evaluate` only records violations (Enterprise-only insight), `disabled` is off. |
| `conditions.ref_name.include` | `["refs/heads/main"]` | Literal pin to the deploy branch. `["~DEFAULT_BRANCH"]` also works and survives a rename. |
| `bypass_actors` | admin (`5`), maintain (`2`), write (`4`) — `RepositoryRole`, `bypass_mode: always` | Maintainers and collaborators can merge without waiting for the gate; everyone else (read/triage, bots, apps) is blocked by it. Never widen it to an `Integration`/`Team`/bot actor. |
| `strict_required_status_checks_policy` | `true` | PR must be up to date with `main` before merge, so the gate runs on the exact tree that will be deployed. |
| `required_approving_review_count` | `1` | No push to `main` lands without review. |

---

## If the API rejects the body

Older API versions reject the newer `pull_request` sub-fields
(`required_review_thread_resolution`, `allowed_merge_methods`, `do_not_enforce_on_create`).
Drop those keys and re-send; the UI route in `docs/ruleset-ui.md` handles them for you.
