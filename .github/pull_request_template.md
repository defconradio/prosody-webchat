# PR Gate: Risk Notes & Validation Evidence

## Summary
<!-- What changed and why. Link the issue: fixes #<n> -->

## Scope & Autonomy Level
- **Autonomy Level:** Low / Medium / High
- **Task Scoping:** Bounded to this repository / branch / issue

## Risk Notes
- **Auth / credential handling touched?** (Yes/No — `auth-bridge/src/**`, password generation, token verification)
- **Firestore rules touched?** (Yes/No — `firestore.rules`)
- **CSP / headers touched?** (Yes/No — `server/Caddyfile`, `web/account/**`)
- **Provisioning / Prosody module touched?** (Yes/No — `server/modules/**`, `server/prosody.cfg.lua.template`)
- **Client bundle / config touched?** (Yes/No — `web/index.html`, `web/bootstrap.js`, `web/config.js`)
- **Workflow / CI touched?** (Yes/No — note any `.github/workflows/` modifications; required contexts are `quality-gate / quality-gate` and `analyze (javascript-typescript)`)
- **Ruleset / branch protection touched?** (Yes/No — `docs/ruleset.json`)
- **Secrets check:** no keys, tokens, or credentials committed (`.env`, `secrets/`, `*.scp` are gitignored)

## Validation Evidence
- [ ] `node --check web/config.js web/bootstrap.js web/main.js web/account/account.js` passes
- [ ] `node --check auth-bridge/src/*.mjs` passes
- [ ] `node --test scripts/converse-config.test.mjs` passes
- [ ] `npm --prefix auth-bridge test` passes
- [ ] `node --test scripts/session-state.test.mjs scripts/evaluation.test.mjs scripts/orchestration.test.mjs scripts/guardrails.test.mjs` passes
- [ ] Registration still closed (`allow_registration = false` in Prosody and `allow_registration: false` in the client)
- [ ] Passwords / tokens are still never logged, stored, or written to an artifact or job summary
- [ ] Reset flow still returns a generic `200` (no email enumeration)
