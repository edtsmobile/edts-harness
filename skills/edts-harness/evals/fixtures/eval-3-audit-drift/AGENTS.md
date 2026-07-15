# AGENTS.md

notif-worker — Background worker that sends email/SMS notifications

## Session Startup

1. Read TASKS.md.
2. Start coding.

## Project Overview

### Tech Stack

Node.js, BullMQ.

### Features

Sends email/SMS notifications from a queue.

### Docs

{{DOCS_HIERARCHY}}

### Project Structure

```
notif-worker/
├── src/
└── test/
```

## Verification

```bash
npm test
npm run e2e
```

| Check | Command | Expectation |
|---|---|---|
| Unit tests | `npm test` | All tests pass |
| E2E | `npm run e2e` | All e2e tests pass |
