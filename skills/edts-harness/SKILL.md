---
name: edts-harness
description: >-
  EDTS company harness for AI coding agents: set up, run, and audit the CLAUDE.md / AGENTS.md /
  TASKS.md harness in any project. Use when setting up a new or existing project for agent work,
  when running a work session with the harness loop (session start, make changes, session end,
  task tracking in TASKS.md), or when auditing harness health into a single-file HTML report.
  In a project that already has this harness, use it for every substantive implementation request
  (bug fix, feature, refactor, configuration, test, investigation, or documentation change), even
  when the user never says "task" and does not name this skill. Triggers: "edts harness", "setup
  harness", "harness loop", "start session", "end session", "audit harness", "please" any work on
  AGENTS.md / TASKS.md in an EDTS project, or any substantive request to change a harnessed project.
license: MIT
---

# EDTS Harness

Set up, run, and audit the EDTS agent harness so coding agents start every session consistently, track one task per session in `TASKS.md`, verify their work, and hand off cleanly.

The harness consists of exactly three files in the target project root:

| File        | Role                                                                            |
| ----------- | ------------------------------------------------------------------------------- |
| `CLAUDE.md` | Entry point for Claude. Contains only `@AGENTS.md` (or references it).          |
| `AGENTS.md` | Instructions: Session Startup, Project Overview, Verification, Session Handoff. |
| `TASKS.md`  | Session task log. One task = one session, newest first.                         |

## Modes

Pick the mode from the user's intent:

| Mode      | When                                                                        | What happens                                                     |
| --------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Setup** | "setup harness", new project, or harness files missing/incomplete           | Create or update `CLAUDE.md`, `AGENTS.md`, `TASKS.md`            |
| **Loop**  | "start session", "continue work", any coding session in a harnessed project | Session start → work → session end, with `TASKS.md` kept current |
| **Audit** | "audit harness", "how healthy is the harness"                               | Run the audit script → single-file HTML report                   |

### Task-registration invariant

In an already harnessed project, treat every substantive user request as a working task even if the
user uses no task-related wording and does not explicitly invoke this skill. After reading only the
harness files needed to orient yourself (`AGENTS.md` and `TASKS.md`), register or resume that task
in `TASKS.md` as `IN PROGRESS` **before** inspecting implementation files, running verification,
or making any other implementation-oriented tool call. Never wait until a code edit or session end
to create the entry.

The only exception is an existing `BLOCKED` or `NOT STARTED` entry: ask the user whether to resume
it or skip it first. Once they choose to resume it, update that same entry to `IN PROGRESS`
immediately. For a fresh request, derive a concise task title and description from the user's words;
do not ask them to phrase it as a task.

## Conventions (all modes)

- **Language**: generated files are written in English.
- **Dates**: always WIB (UTC+7), format `Sun, 7 Apr 2026 13.00 WIB`. Get the current timestamp with:
  ```bash
  TZ=Asia/Jakarta date "+%a, %-d %b %Y %H.%M WIB"
  ```
- **Task statuses**: exactly `NOT STARTED` | `IN PROGRESS` | `DONE` | `BLOCKED`.
- **PIC**: every task entry has a `- **PIC:**` line directly **above** `- **Status:**`. Fill it automatically at task creation from:
  ```bash
  git config user.name
  ```
  If that returns nothing, use `Unknown`. Multiple developers are comma-separated (`Alfin Syahruddin, Jane Doe`). When resuming an existing task, check whether the current `git config user.name` is already listed — if not, **append** it to the existing PIC line rather than replacing it.
- **Task subsection formats**: `Description` is a plain `-` list or prose — **never checkboxes**. `Progress` is **always a table** with exactly these columns: `Status | Sub-Task | PIC | Evidence`:
  - `Status`: exactly one symbol — ⚪️ not started, 🟡 in progress, 🔴 blocked, ✅ done.
  - `Sub-Task`: what is being done.
  - `PIC`: the developer on that sub-task, from `git config user.name` (comma-separated if more than one). Leave it `-` while the row is ⚪️; fill it the moment the row goes 🟡, ✅, or 🔴.
  - `Evidence`: what proves it — a command/output, file, or link; `None` if not yet available.

  When a row's state changes, flip only the `Status` cell (⚪️ → 🟡 → ✅, or → 🔴 if it gets blocked), set `PIC`, and fill in `Evidence` — **never reword the `Sub-Task` cell**. `Decisions` and `Blockers` are plain `-` lists. Use `None` when a subsection has nothing yet.
- **Legend**: the `TASKS.md` header carries the sub-task status legend (⚪️ Not Started, 🟡 In Progress, 🔴 Blocked, ✅ Done). Keep it there; restore it if missing.
- **Archiving**: see [Task archiving](#task-archiving).
- **Git**: never auto-commit. Update files and report; committing is the user's decision.
- **Overwrites**: never blindly overwrite an existing `CLAUDE.md`, `AGENTS.md`, or `TASKS.md` — modify them in place, preserving user content.

## Task archiving

A task is **complete** when its `Status` is `DONE` **and** every row in its Progress table is ✅. The
moment both hold, archive it in the same turn — do not leave it sitting in `TASKS.md`.

This applies to **every** task with no exceptions, including the "Set up EDTS harness" task created by
Mode 1 and any task you just finished in the same session you created it. Archive before you report
back to the user; a `DONE` all-✅ task still present in `TASKS.md` when your turn ends is a bug.

1. Get the archive timestamp (now, WIB) and the PIC:
   ```bash
   TZ=Asia/Jakarta date "+%Y-%m-%d-%H.%M"
   ```
2. Ensure the destination exists (`-p`, so it is created only when missing and never errors):
   ```bash
   mkdir -p archived/tasks/<yyyy>/<mm>/<dd>
   ```
3. Write the task to `archived/tasks/<yyyy>/<mm>/<dd>/<hh.mm>-<task-name>.md`, where `<task-name>` is
   the task title lowercased, kebab-cased, non-alphanumerics collapsed to `-` (e.g. `Fix login
   redirect` → `archived/tasks/2026/07/20/14.35-fix-login-redirect.md`). The file contains the task
   entry verbatim — its `##` heading, `PIC` / `Status` / `Date` lines, and all four subsections —
   plus an `- **Archived:** <full WIB timestamp>` line under `Date`.
4. **Remove the entry from `TASKS.md` entirely.** `TASKS.md` holds only active work
   (`NOT STARTED` / `IN PROGRESS` / `BLOCKED`); do not leave a stub, a copy, or an index line.
5. Tell the user which file was written.

`archived/tasks/` is created on demand — never assume it exists, and never fail because it doesn't.

## Mode 1 — Setup

Works for both new (empty) and existing projects.

### 1. Inspect the project first

Before writing anything, gather real facts (do not guess):

- Existing `CLAUDE.md`, `AGENTS.md`, `TASKS.md` — read fully if present.
- Package manifests: `package.json`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, `pom.xml`, `build.gradle(.kts)`, `*.csproj`, `Makefile`, `docker-compose.yml`, CI configs.
- `README.md` and any `docs/` folder (note each doc's path and what it covers).
- Folder tree, ~2 levels deep (ignore `node_modules`, `.git`, `dist`, `build`, `.venv`, `__pycache__`).

### 2. CLAUDE.md rules

- If `CLAUDE.md` does **not** exist: create it containing **only** the text `@AGENTS.md` (see [templates/CLAUDE.md.template](templates/CLAUDE.md.template)).
- If `CLAUDE.md` exists: keep all existing content. If it does not already reference `AGENTS.md`, add a line `@AGENTS.md` at the top.

### 3. AGENTS.md rules

- If `AGENTS.md` does **not** exist: generate it from [templates/AGENTS.md.template](templates/AGENTS.md.template), replacing every `{{PLACEHOLDER}}` with real content from your inspection. Never leave a placeholder token in the output.
- If `AGENTS.md` exists: preserve its content and add any **missing required sections**; refresh sections that are clearly stale (e.g. tech stack no longer matches manifests) and tell the user what you changed.

Required capabilities (the headings may use different wording; assess whether the content serves the
same purpose rather than requiring these exact names):

1. **Session Startup** — invoke the `edts-harness` skill first (MANDATORY, every session, no exceptions), then check `TASKS.md` (with the BLOCKED/NOT STARTED rule below), set the working task's status to `IN PROGRESS` immediately (in place if resuming, or a new entry if starting fresh) before inspecting implementation files, running verification, or making code changes, then run verification and read relevant docs if they exist.
2. **Project Overview** — tech stack/requirements, features of the project, docs hierarchy (concrete paths + one-line description each; omit if no docs), project folder hierarchy.
3. **Verification** — the exact commands that must pass (compile/build, lint, unit test, e2e...). **Only list checks the project actually has** — detect from manifests/scripts; do not invent lint/test/e2e steps that are not configured. For an empty project, state the minimal check (e.g. compile) and note that this section must grow as tooling is added.
4. **Session Handoff** — when resuming work, read `TASKS.md` for context from the previous session; when making **every** change or decision, update it.

### 4. TASKS.md rules

- If `TASKS.md` does **not** exist: create it from [templates/TASKS.md.template](templates/TASKS.md.template) — including the sub-task status legend — with one initial task titled "Set up EDTS harness", PIC from `git config user.name`, status `DONE`, dated now (WIB), describing what was created, and a Progress table whose rows are all ✅.
- **The setup task is archived like any other.** It is `DONE` with every sub-task ✅, so before finishing Setup, run [Task archiving](#task-archiving) on it: write `archived/tasks/<yyyy>/<mm>/<dd>/<hh.mm>-set-up-edts-harness.md` and remove the entry from `TASKS.md`. There is no exemption for it. A freshly set-up project therefore ends with `TASKS.md` holding the header and legend but **no task entries** — that is the correct end state, not a bug. Keep the `---` separator and the header intact so the next session has a place to write.
- If `TASKS.md` exists: keep it; fix format drift only (statuses, date format, missing legend, missing `PIC` line/column, `Task` → `Sub-Task` column header, section order — newest first) and report what you normalized. Do not retro-fill PIC for tasks you have no author for — use `Unknown`.

### 5. Finish

Archive the setup task per [Task archiving](#task-archiving) if you have not already.

Report what was created/modified per file, including the archived task file path. Mention that Mode 3 (Audit) is available to check the harness score — **do not run it yourself**; only run Mode 3 if the user explicitly asks for an audit.

## Mode 2 — Loop

The working loop for any session in a harnessed project.

### Session start

1. **Invoke the `edts-harness` skill (MANDATORY)** — this is step one of every session, before anything else. If you are reading this because `AGENTS.md` was just loaded, confirm the skill is active now.
2. Read `TASKS.md`. If any task is `BLOCKED` or `NOT STARTED`, **ask the user** whether to continue that task or skip it for now and do what the user wants instead. Never silently pick one.
3. **Set the working task's status to `IN PROGRESS` immediately — this is not deferred to session end and must happen before inspecting implementation files, running verification, or editing code:**
   - Resuming an existing `NOT STARTED` or `BLOCKED` task the user chose to continue: update that **same entry in place** (status → `IN PROGRESS`; do not create a duplicate). Append your `git config user.name` to the task's PIC line if it is not already there. Note the resumption under Decisions, or as a new row in the Progress table, so the status change has a visible reason.
   - Starting fresh work not tied to an existing task: add a **new** task entry at the top of `TASKS.md` with PIC (from `git config user.name`), status `IN PROGRESS`, current WIB date, description (list if more than one item), and Progress/Decisions/Blockers set to `None`. A substantive user request is fresh work even if it never says “task” or “use edts-harness”.
4. Run the verification commands from `AGENTS.md`. If the baseline fails, surface it and fix that before taking new scope.
5. Read the docs relevant to the task (from the Project Overview docs list). Only what the task needs.

### During the session

- `TASKS.md` must reflect the real status at all times, not just at session end. The moment status changes — work starts (`IN PROGRESS`), a blocker appears (`BLOCKED`), work finishes (`DONE`) — write it immediately.
- After **every** meaningful change or decision, update the current task entry: add or flip rows in the Progress table (flip the `Status` cell ⚪️ → 🟡 → ✅ or 🔴, set `PIC`, and fill `Evidence` — **never reword the `Sub-Task` cell**), append Decisions, record Blockers as they appear. Do not batch this for the end.
- Stay on the current task. New ideas out of scope → add as a new `NOT STARTED` task entry instead of drifting.

### Session end

1. Run verification again; record the outcome as `Evidence` on the relevant Progress row(s).
2. Set the final status: `DONE` (verified), `BLOCKED` (name the blocker, e.g. "needs manual verification", "AI token usage limit exceeded"), or leave `IN PROGRESS` only if the user is continuing immediately.
3. Ensure the entry is complete enough that a fresh session can resume from `TASKS.md` alone.
4. If the task is now `DONE` **and** every Progress row is ✅, archive it per [Task archiving](#task-archiving) before reporting.
5. Report the summary to the user. Do **not** commit; mention that the working tree has changes if it does.

## Mode 3 — Audit

**Explicit request only.** Never run this mode on your own initiative — not automatically at the end of Setup, not automatically at the end of a Loop session. Run it only when the user asks to audit, check, or score the harness.

Run the bundled script (paths relative to the repo containing this skill):

```bash
node skills/edts-harness/scripts/audit-harness.mjs --target /path/to/project
```

Options:

- `--output FILE` — where to write the report (default: `harness-audit.html` in the target project).
- `--json` — also print machine-readable results.
- `--min-score N` — exit non-zero below this overall score (default 70).

The script performs deterministic static checks (no project commands are executed) across four categories — Files & Wiring, AGENTS.md Structure, TASKS.md Format, Quality Signals — and renders a single-file HTML report from [templates/audit-report.html](templates/audit-report.html) (fixed EDTS enterprise theme, accent `#16306F`, white background). Do not hand-write the report HTML; always go through the script so the UI stays predictable.

After running it, use your own in-session LLM judgment to review the actual `AGENTS.md` and reconcile
any section-structure findings. A section fulfills the harness when its content has the required
purpose, even if its title is different (for example, “Repository Guide” can serve as “Project
Overview”). Do not recommend renaming a section merely to satisfy a literal heading check; report a
real missing capability only. The script uses broad aliases and content signals as a first pass, but
the final audit assessment is semantic, not keyword-only.

After running, tell the user in chat: overall score, weakest category, and the top 2–3 recommended fixes from the report. If the user wants the fixes applied, that is Setup mode on the existing project.

## Design rules

- Keep `AGENTS.md` lean (target under ~150 lines): routing and invariants, not an encyclopedia. Facts live in project docs; `AGENTS.md` points to them with concrete paths.
- `TASKS.md` is the single source of session state. Prefer updating it over relying on chat history.
- Verification must be copy-paste runnable. A check that can't be run is worse than no check.
- One task per session. Old `IN PROGRESS` tasks from previous sessions are a smell — close them as `DONE` or `BLOCKED`.
- `TASKS.md` shows only live work. Finished tasks live in `archived/tasks/` — history is preserved, the working file stays short.

## Deliverable checklist (Setup)

- [ ] `CLAUDE.md` exists and references `@AGENTS.md`
- [ ] `AGENTS.md` with all four required sections, no `{{placeholders}}`, verification limited to real checks
- [ ] `TASKS.md` with the sub-task legend, and the setup task archived to `archived/tasks/` (so it lists no active entries)
- [ ] `archived/tasks/<yyyy>/<mm>/<dd>/<hh.mm>-set-up-edts-harness.md` holds the full setup entry (PIC, status, WIB date, Description/Progress/Decisions/Blockers)
- [ ] Audit (Mode 3) mentioned as available — **not run automatically**; only on explicit user request
