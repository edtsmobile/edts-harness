# AGENTS.md

## Starting a Work Session

1. Invoke `edts-harness` before work.
2. Read `TASKS.md`; ask before resuming a BLOCKED or NOT STARTED entry.
3. Mark the working entry IN PROGRESS before inspecting implementation files, running checks, or editing code.
4. Run the quality checks and read relevant documentation.

## Repository Guide

### Tech Stack

Node.js and Express.

### Features

- Creates and lists customer orders.

### Project Structure

`src/` contains the service and `test/` contains its tests.

## Quality Checks

```bash
npm test
npm run lint
```

## Continue Later

Read `TASKS.md` when resuming. Update it after every change or decision, record verification evidence, and finish work as DONE or BLOCKED.
