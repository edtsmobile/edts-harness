# AGENTS.md

order-service — Order management service for the checkout team

## Session Startup

Do this at the start of every session, before writing code:

1. **Invoke the `edts-harness` skill (MANDATORY)** — always load it first, every session, no exceptions. It drives everything below.
2. **Read `TASKS.md`** — session context, newest task first.
   - If any task is `BLOCKED` or `NOT STARTED`: ask the user whether to continue that task, or skip it for now and do what the user wants instead. Never silently pick one.
3. **Run verification** (see [Verification](#verification)) to confirm the baseline is healthy. If it fails, fix that first before taking new scope.
4. **Read relevant docs** for the task at hand (see [Docs](#docs)). Only read what the current task needs.
5. **Set the working task's status to `IN PROGRESS` immediately, before any code changes:**
   - Resuming an existing `NOT STARTED` / `BLOCKED` task: update that same entry in place — do not duplicate it.
   - Starting fresh work: add a new task entry at the top of `TASKS.md` (status `IN PROGRESS`).

## Project Overview

### Tech Stack

Node.js, Express 4. No database yet — in-memory array for orders.

### Features

- `GET /api/orders` — list orders
- `POST /api/orders` — create an order

### Docs

No additional docs beyond this file and the README.

### Project Structure

```
order-service/
├── src/index.js
├── test/index.test.js
└── package.json
```

## Verification

Run before claiming any work done. All listed checks must pass.

```bash
npm test
npm run lint
```

| Check | Command | Expectation |
|---|---|---|
| Unit tests | `npm test` | All tests pass |
| Lint | `npm run lint` | No lint errors |

Only checks that exist in this project are listed. Do not run or invent lint / unit test / e2e steps that are not configured here.

## Session Handoff

- When resuming work, read `TASKS.md` for context from the previous session.
- `TASKS.md` reflects real-time status — update Status the moment it changes (work starts → `IN PROGRESS`, a blocker appears → `BLOCKED`, work finishes → `DONE`), not only at session end.
- When making **every** change or decision, update the current task entry in `TASKS.md` immediately — Progress checklist, Decisions, Blockers.
- Before ending a session: run verification, confirm the final task status (`DONE` | `BLOCKED` | `IN PROGRESS` | `NOT STARTED`), and record blockers so the next session can resume from `TASKS.md` alone.
- Task dates are WIB (UTC+7), format `Sun, 7 Apr 2026 13.00 WIB`:

  ```bash
  TZ=Asia/Jakarta date "+%a, %-d %b %Y %H.%M WIB"
  ```
