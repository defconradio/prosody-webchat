# Activating the quality gate (web UI)

`docs/ruleset.json` uses the **REST API** field names. GitHub's **web UI** asks for the same
information with different labels, so the table below is the translation. Follow the UI path; if you
prefer the API, use `docs/ruleset-api.md`.

The important part in both cases is the exact status-check names: **`quality-gate / quality-gate`**
and **`analyze (javascript-typescript)`**.

> **How the UI shows them.** In the "Add checks" search box, type the **job name** GitHub reports —
> for the CodeQL matrix job that is `analyze (javascript-typescript)`, and for the reusable quality
> gate it is `quality-gate / quality-gate`. If the search finds nothing, the workflow has never run
> on the branch yet; that is the chicken-and-egg rule below.

---

## Before you start — the chicken-and-egg rule

A required status check only works once GitHub has *seen* a check with that name at least once. If you
activate the ruleset before the workflow has ever run, GitHub cannot match the context to anything
and the PR sits in "Expected — waiting for status" forever.

Do it in this order:

1. Merge (or open a PR with) `.github/workflows/evaluation.yml` **and**
   `.github/workflows/codeql.yml` so they exist on `main`.
2. Confirm both jobs have run green at least once — Actions tab → the workflow → a run on `main`.
3. Only then activate the ruleset below.

---

## Step by step

1. Repo → **Settings** → **Rules** → **Rulesets** → **New ruleset** → **New branch ruleset**.
2. **Ruleset Name**: `Quality and security gate`
3. **Enforcement status**: **Active**
4. **Bypass list**: add the three repository roles that should be able to merge without waiting for
   the gate — **Repository admin**, **Repository maintain**, and **Repository write**. Everyone below
   write (read/triage), plus bots and GitHub Apps, stays blocked by the checks.
5. **Target branches** → **Add target** → **Include** → `refs/heads/main`
   (or "Include default branch"). Do **not** type `master` — your default branch is **`main`**.
6. Tick these rules:

   | UI checkbox | What to enter | Comes from `ruleset.json` |
   |---|---|---|
   | ✅ **Require a pull request before merging** | Approvals: `1` | `rules: [pull_request]` |
   | &nbsp;&nbsp;↳ Dismiss stale approvals on new commits | **on** | `dismiss_stale_reviews_on_push: true` |
   | &nbsp;&nbsp;↳ Require approval of the most recent push | **on** | `require_last_push_approval: true` |
   | &nbsp;&nbsp;↳ Require conversation resolution before merging | **on** | `required_review_thread_resolution: true` |
   | ✅ **Require status checks to pass** | | `rules: [required_status_checks]` |
   | &nbsp;&nbsp;↳ **Add checks** → search | **`quality-gate / quality-gate`** | `context` |
   | &nbsp;&nbsp;↳ **Add checks** → search | **`analyze (javascript-typescript)`** | `context` |
   | &nbsp;&nbsp;↳ Require branches to be up to date before merging | **on** | `strict_required_status_checks_policy: true` |
   | ✅ Block force pushes | — | `rules: [non_fast_forward]` |
   | ✅ Restrict deletions | — | `rules: [deletion]` |

7. **Create**.

---

## Verifying it actually works

1. Open a throwaway PR that touches `auth-bridge/src/validation.mjs`.
2. Actions should start runs named **Evaluation Gate** and **CodeQL**.
3. On the PR, both contexts show as required checks.
4. Break something on purpose — flip a `HANDLE_RE` boundary — and confirm the checks go red and the
   merge button is disabled. Undo it.

If step 2 shows "Expected — waiting for status" instead of running, the check name does not match the
job. The job's `name:` in the workflow YAML *is* the context string; they must be identical, and job
names must be unique across all workflows in the repo.

---

## Why `strict_required_status_checks_policy` is on

Strict mode forces every PR to be brought up to date with the latest `main` before merging, so the
gate always scans the exact tree that will be deployed — not a stale merge of your branch with an
older `main`.

The cost: after `main` moves, you must merge or rebase your branch once before the merge button
turns green.
