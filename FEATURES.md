# Features

> Scope backbone, grouped by epic (one epic = one PRD = one ID prefix).
> Status: 🟡 not started · 🔵 in progress · ✅ done · 🔴 blocked · 🟠 needs verification
> **One feature is active at a time per person** (see `state/<name>.md`) — the backlog may span epics.
> `By` = who actually did the work, from `git config user.name` on the machine that ran it.
> Completed feature detail → `archive/features/`. Completed *epics* → `archive/epics/`, listed under Shipped.

| Epic | Progress | Active / open |
|------|:--------:|---------------|
| harness-kit v1 | 19/19 | — |

---

## Epic · harness-kit v1

**PRD:** `docs/plan.md` · **Prefix:** `hk-`
**Started:** 2026-07-19 · **Started by:** Jovanes Jovanotti

| ID | Feature | Status | By | Depends on | Evidence |
|----|---------|:------:|----|------------|----------|
| hk-001 | Templates for the generated harness | ✅ | Jovanes Jovanotti | — | 8 templates, commit 7d4779c |
| hk-002 | Stack profiles as data | ✅ | Jovanes Jovanotti | — | 5 profiles, commits 91638f8 + e27c177 |
| hk-003 | Generator: detect, probe, render | ✅ | Jovanes Jovanotti | hk-001, hk-002 | commit d9e943f; probed a real iOS repo correctly |
| hk-004 | Audit with drift detection | ✅ | Jovanes Jovanotti | hk-003 | commit 46b17b4; caught 7/7 planted defects |
| hk-005 | Dogfood: harness-kit governs itself | ✅ | Jovanes Jovanotti | hk-004 | [archive](archive/features/hk-005.md) |
| hk-006 | Rotation: move closed work to archive | ✅ | Jovanes Jovanotti | hk-005 | [archive](archive/features/hk-006.md) |
| hk-007 | Loop-mode reference doc | ✅ | Jovanes Jovanotti | hk-005 | [archive](archive/features/hk-007.md) |
| hk-008 | More profiles: python, go, flutter, android | ✅ | Jovanes Jovanotti | hk-002 | [archive](archive/features/hk-008.md) |
| hk-009 | HTML audit report | ✅ | Jovanes Jovanotti | hk-004 | [archive](archive/features/hk-009.md) |
| hk-010 | Fix flaky staleness check | ✅ | Jovanes Jovanotti | hk-004 | [archive](archive/features/hk-010.md) |
| hk-011 | Handle repos that already have a harness | ✅ | Jovanes Jovanotti | hk-003, hk-004 | [archive](archive/features/hk-011.md) |
| hk-012 | Regression tests, one per known bug | ✅ | Jovanes Jovanotti | hk-011 | [archive](archive/features/hk-012.md) |
| hk-013 | CI on every push | ✅ | Jovanes Jovanotti | hk-012 | [archive](archive/features/hk-013.md) |
| hk-014 | Conditional "Knowledge graphs" section — detect graphify / code-review-graph, omit when neither is installed | ✅ | Jovanes Jovanotti | hk-003 | `scripts/lib/knowledge-graphs.mjs`; `tests/regression.test.mjs` bug 7a/7b/7c; `SELFTEST: PASS` |
| hk-015 | Knowledge graphs section claims only what was detected — gate the hook, gitignore and skills sentences on real signals | ✅ | Jovanes Jovanotti | hk-014 | `tests/regression.test.mjs` bug 8a/8b/8c/8d; 29/29 tests, `SELFTEST: PASS`, `HARNESS_VERIFY: PASS`; verified against real repo `twyne-ios` (PostToolUse yes / pre-commit no / graphify hooks no) |
| hk-016 | Placeholder check ignores a placeholder *named* in prose — a doc row citing `` `{{FOO}}` `` in backticks is not a leftover | ✅ | Jovanes Jovanotti | hk-004 | [archive](archive/features/hk-016.md) |
| hk-017 | Generated `verify.sh` skips lint when no lint-relevant file changed since the last passing run | ✅ | Jovanes Jovanotti | hk-003 | [archive](archive/features/hk-017.md) |
| hk-018 | State freshness check ignores merge commits and teammates' commits | ✅ | Jovanes Jovanotti | hk-010 | [archive](archive/features/hk-018.md) |

---

## Shipped

Completed epics, rotated to `archive/epics/`. One line each.

_None yet._
