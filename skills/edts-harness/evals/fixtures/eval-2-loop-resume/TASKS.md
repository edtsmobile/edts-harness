# TASKS.md

> Session task log. One task = one session, newest task first.
> Statuses: `NOT STARTED` | `IN PROGRESS` | `DONE` | `BLOCKED`

---

## Add rate limiting to POST /api/orders

- **Status:** NOT STARTED
- **Date:** Fri, 10 Jul 2026 09.00 WIB

### Description

- Checkout team reported a partner integration hammering `POST /api/orders` and causing spikes.
- Add a basic in-memory rate limiter (e.g. `express-rate-limit`) scoped to that route: max 20 requests per minute per IP.

### Progress

| Status | Task | Evidence |
|---|---|---|
| 🟡 | Install and wire up rate limiting middleware | None |
| 🟡 | Add test covering the 429 response after the limit is exceeded | None |

### Decisions

- None

### Blockers

- None

---

## Set up EDTS harness

- **Status:** DONE
- **Date:** Mon, 6 Jul 2026 14.30 WIB

### Description

- Created `CLAUDE.md`, `AGENTS.md`, and `TASKS.md` for order-service per the EDTS harness.

### Progress

| Status | Task | Evidence |
|---|---|---|
| ✅ | Created CLAUDE.md referencing AGENTS.md | `CLAUDE.md` |
| ✅ | Created AGENTS.md with all required sections | `AGENTS.md` |
| ✅ | Created TASKS.md | `TASKS.md` |

### Decisions

- None

### Blockers

- None
