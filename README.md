# edts-harness

Generates and audits a reliability harness for AI coding agents — in any repo, on any stack
(frontend, backend, mobile).

The model is capable; the harness is what makes it *reliable*. `edts-harness` scaffolds the
files an agent needs to start consistently, stay in scope, prove its work before claiming
done, and resume cleanly after a context reset — then audits them as they drift.

Agent-agnostic by design: it generates `AGENTS.md` (with `CLAUDE.md` as a pointer), and all
attribution comes from `git config`, so it works the same under Claude Code, Codex, or Cursor.

## Install

```bash
npx skills add edtsmobile/edts-harness
```

This pulls the skill from [github.com/edtsmobile/edts-harness](https://github.com/edtsmobile/edts-harness)
into your project's skills so any agent working in that repo can load it. Nothing else to
configure — the skill scaffolds its own files on first use.

## Quick start

In a new or existing project, tell your agent:

> Set up edts-harness in this repo.

That triggers **create** mode: it detects your stack, probes the environment for real values
(package manager, test script, scheme — whatever applies), and writes the harness files below.
Every project gets the **full** file set — there's no lite/standard tier to choose, so every
team in the company ends up with the same shape of harness.

From then on, every session an agent works in the repo starts with:

> Load the edts-harness skill and start a session.

which runs **loop** mode — session start, work, verify, handoff — using the files it wrote.

## Modes

| Mode | When | What happens |
|---|---|---|
| **create** | New or existing repo with no harness | Detects the stack, probes the environment, writes the harness files |
| **loop** | Any working session in a harnessed repo | Session start → work → verify → handoff |
| **migrate** | Repo already has some other harness (a `progress.md`, `feature_list.json`, `init.sh`...) | Moves every rule, lesson, and piece of history into the new files — nothing is deleted |
| **audit** | On request only | Scores harness health, reports drift, optional HTML report |

`create` refuses to run in a repo that already has a harness of any kind — writing new files
alongside an old instruction file means an agent silently keeps following the old one. Use
`migrate` there instead.

## What it generates

| File | Job |
|---|---|
| `CLAUDE.md` | One-line pointer to `AGENTS.md` — one source of truth |
| `AGENTS.md` | The router: startup order, verification command, definition of done |
| `CONSTITUTION.md` | Owns every rule + dated decisions. Always in context, never archived |
| `FEATURES.md` | Scope backbone — epics, status, dependency graph, `By` owner, evidence |
| `state/<name>.md` | One file per person: what *I'm* doing now. Never merge-conflicts |
| `archive/` | Finished features & sessions, rotated out of the hot files — see below |
| `JOURNAL.md` | Author-stamped lessons, promoted to rules when they generalize |
| `evaluator-rubric.md` | Maker-checker yardstick for grading whether finished work is actually good, not just structurally present |
| `verify.sh` | The gate. Only checks the project actually has; prints `HARNESS_VERIFY: PASS/FAIL` as machine-parseable evidence |

Nothing above is invented — `create` only lists a check if it found the real command for it
(a real npm script, a real test target). A check that can't run is worse than no check.

### How archiving actually works

`archive/` is not filled by a background script. When a feature closes, the agent follows a
written procedure: write the feature's full detail to `archive/features/<id>.md` first, link
it from the `Evidence` cell in `FEATURES.md`, *then* delete the inline detail — in that order,
so an interrupted session never loses the proof. `audit` mode is what catches it if that step
gets skipped: a feature marked done with a broken archive link is reported as a real defect.

## Why one file per person

Git only conflicts when two branches change the *same lines of the same file*. Giving each
person their own `state/<git config user.name>.md` makes merge, rebase, and cherry-pick
conflict-free by construction — no merge strategy, no `.gitattributes`, nothing to forget.
Team-wide visibility lives in `FEATURES.md`, which merges normally.

## Stack support

Nine stack profiles ship today: iOS/Xcode, Android/Gradle, Node backend, Node CLI tool, React
web, Python, Go, Flutter, and a generic fallback for anything else. `create` detects the stack
automatically; `--stack <id>` forces one. Adding a stack means adding one file under
`skills/edts-harness/profiles/` — no code changes.

## Status

v1 scope complete: 15/15 features shipped, 25/25 tests passing, and the tool's own self-audit
scores 100. `edts-harness` governs itself — this repo carries its own generated harness, and
`npm test` generates a fresh harness into a throwaway repo and audits it, so the project's
verification is the tool doing its actual job. See [FEATURES.md](FEATURES.md) and
[docs/plan.md](docs/plan.md).

## License

MIT
