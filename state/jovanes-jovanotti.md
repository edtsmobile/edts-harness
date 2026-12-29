# State — Jovanes Jovanotti

> Your personal working state. One file per person (`state/<git config user.name>.md`),
> so merge / rebase / cherry-pick never conflict — nobody else ever writes here.
> Keep it small — cap ~100 lines. Finished work rotates to `archive/`.
> Team-wide view of who's doing what lives in `FEATURES.md`, not here.

## Now

- **Objective:** Ship harness-kit v1 — generator, audit, and the repo governing itself.
- **Active feature:** none.
- **Status:** ✅ 19/19 done. hk-018 (false stale-state warning) closed on `phase-15/state-freshness`,
  pushed, not merged yet. Everything before it is merged to `main`.
- **Last verify:** `./verify.sh test` → 51/51 passing, `SELFTEST: PASS`,
  `HARNESS_VERIFY: PASS (test)` (2026-12-29).

## Next step

Two open threads:

1. **Merge `phase-15/state-freshness`** to `main` through a PR. After that no feature is open.
   Pushing: git's saved login (`Jovanes-Jovanotti`) is read-only here; `Jovanotti-Dev` can write.
2. **twyne-ios cleanup** (user's repo, not this one): `.mcp.json` `cwd` points at
   `GitHub/twyne-ios`, but the repo actually lives at `GitHub/Twyne/twyne-ios` — that path does
   not exist, so code-review-graph's server has been aimed at nothing. No git hooks installed
   either; graphify last built 2026-07-26 while all 146 Swift files changed since. User said
   they'd check it themselves.

## Parked

- **Install a graph tool on `edts-klikidm-ios`** (1,577 Swift files / 301k lines, currently
  zero graph tooling, `AGENTS.md` is 3 lines). Recommended graphify. Blocked on confirming
  whether a full build ships office source to an API.

## Notes

- `FEATURES.md` epic count read `15/15` while only 14 rows existed; corrected to `16/16`
  alongside hk-015. Worth a glance if the count drifts again.

## In flight elsewhere

- None.

## Blockers

- None.

## Changes (this session)

| File | Change | Why |
|------|--------|-----|
| `tests/` | New — 22 unit + regression tests | hk-012 |
| `scripts/lib/parse.mjs` | Fixed `|:-:|` separator parsed as data | Found by the new parser tests |
| `.github/workflows/ci.yml` | New — CI on Node 20/22/24, Ubuntu | hk-013 |
| `scripts/lib/knowledge-graphs.mjs` | New — detects graphify/code-review-graph, builds conditional section | hk-014 |
| `scripts/create.mjs` | Wired `KNOWLEDGE_GRAPHS_SECTION` value | hk-014 |
| `templates/AGENTS.md.template` | Added `{{KNOWLEDGE_GRAPHS_SECTION}}` placeholder | hk-014 |
| `tests/regression.test.mjs` | Bug 7a/7b/7c — detection + section + create.mjs integration | hk-014 |
| `references/create.md`, `FEATURES.md` | Documented behavior, closed hk-014 | hk-014 |
| `scripts/lib/knowledge-graphs.mjs` | Detector returns which signals fired; prose gated on them | hk-015 |
| `tests/regression.test.mjs` | Bug 8a/8b/8c/8d — bare install, wired install, bad JSON, ignore-rule spellings | hk-015 |
| `references/create.md`, `FEATURES.md` | Documented claim-only-what-was-detected, closed hk-015 | hk-015 |
| `templates/verify.sh.template` | Lint skip: hashes names + contents, marker inside `.git`, runs when unsure | hk-017 |
| `profiles/{node-*,web-react,android-gradle}.mjs` | `lintWatch` lists, including config and manifests | hk-017 |
| `scripts/create.mjs` | Renders `lintWatch`; empty when there is no lint command | hk-017 |
| `tests/lint-skip.test.mjs` | New — 11 tests on the real generated script | hk-017 |
| `references/create.md`, `FEATURES.md`, `archive/features/hk-017.md` | Documented and closed hk-017 | hk-017 |
| `scripts/lib/placeholders.mjs` | New — tells an unfilled placeholder from one named in code quoting | hk-016 |
| `scripts/lib/checks.mjs`, `scripts/lib/render.mjs` | Check uses it per file; exported `TEMPLATES_DIR` | hk-016 |
| `tests/regression.test.mjs` | Bug 9a–9e — named, live, malformed quoting, raw templates | hk-016 |
| `FEATURES.md`, `archive/features/hk-016.md` | Closed and rotated hk-016 | hk-016 |
| `scripts/lib/freshness.mjs` | New — last state commit vs the owner's own later non-merge commits | hk-018 |
| `scripts/audit.mjs`, `scripts/lib/checks.mjs` | Use it; reworded the check | hk-018 |
| `tests/freshness.test.mjs`, `tests/regression.test.mjs` | 6 new tests; bug 3 adapted to the new input | hk-018 |
| `FEATURES.md`, `archive/features/hk-018.md` | Logged and closed hk-018 | hk-018 |

_Ground truth: run `git diff --stat` to confirm this table matches reality._
