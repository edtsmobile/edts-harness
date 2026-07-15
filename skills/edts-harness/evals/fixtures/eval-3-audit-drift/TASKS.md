# TASKS.md

## Add retry backoff to SMS jobs

- Status: IN PROGRESS
- Date: 2026-06-02

### Description

- [ ] Add exponential backoff
- [ ] Cap retries at 5

### Progress

- Looked into bullmq retry options
- Started implementing

### Decisions

- Use bullmq's built-in backoff instead of custom

### Blockers

None

## Fix flaky email test

- Status: IN PROGRESS
- Date: 2026-05-20

### Description

- [ ] Investigate flaky test in test/email.test.js

### Progress

- N/A

### Decisions

- N/A

### Blockers

- N/A
