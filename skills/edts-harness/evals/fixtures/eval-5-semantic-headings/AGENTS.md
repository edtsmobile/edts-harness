# AGENTS.md

## Starting a Work Session

1. Invoke the `edts-harness` skill (MANDATORY).
2. Read `TASKS.md`; ask whether to continue a BLOCKED or NOT STARTED entry.
3. Set the current task to IN PROGRESS immediately before implementation work.
4. Run the quality checks and read relevant docs.

## Repository Guide

### Technology

Node.js and Express.

### What it does

Creates and lists customer orders.

### Layout

`src/` contains the service and `test/` contains tests.

## Quality Checks

```bash
npm test
```

## Continue Later

When resuming, read `TASKS.md`. Update it for every change or decision, record verification evidence, and leave the task DONE or BLOCKED.
