# Eventora — Test Report

Verified results for the current `master` (after Phase 8.3 integration
testing). Counts below are reproduced by running the commands in this file;
no output was fabricated or copied from elsewhere.

## Summary

| Suite | Command | Result |
| --- | --- | --- |
| Backend (pytest) | `python -m pytest tests -q` (in `backend/`) | **111 passed** |
| Frontend (Vitest) | `npm test` (in `frontend/`) | **67 passed** |
| TypeScript | `npx tsc --noEmit` (in `frontend/`) | passed (no errors) |
| Production build | `npm run build` (in `frontend/`) | passed (`tsc -b && vite build`) |

Backend runs against a real PostgreSQL **test** database
(`event_ticket_booking_test_db`); the suite refuses to start against any
other database name, so development data cannot be touched by tests.

## Backend coverage (111 tests)

- **Auth & security:** registration, duplicate registration (`409`), login,
  wrong password, JWT issue/verify/expiry, `/auth/me`, role handling.
- **Events:** create/list/detail, search & filters (name, category, price
  range, sorting), update, add-seats, soft delete, duplicate event code
  (`409`), validation (`422`), date handling.
- **Bookings:** book (server-side pricing, seat decrement, availability
  checks), own-history listing, owner-only cancellation (seats restored
  exactly once, already-cancelled rejected), booking deleted events.
- **Concurrency:** parallel bookings cannot oversell an event; a cancel
  racing a booking resolves serializably (final seat count consistent).
- **Config/env:** root `.env` resolution is anchored to the source files,
  not the process working directory.
- **Frontend contract tests** (`tests/test_frontend_contract.py`, 15 tests):
  replay browser-exact JSON (numeric `ticket_price`, `toISOString()` dates,
  `{tickets}`-only bodies, search query params) through the real FastAPI
  app and assert the TypeScript-facing shapes (string Decimals, nested
  event summary, `cancelled_at: null` before cancellation, string-vs-array
  `detail` on 422s), covering auth round-trip, admin CRUD/add-seats,
  search, booking, cancellation ownership, and a full customer journey.

## Frontend coverage (67 tests)

Component/page tests with Testing Library (existing mocking approach): auth
flows, event listing/detail/search UI, booking UI, admin pages, and shared
UI components.

**API-client contract tests** (`src/__tests__/apiContract.test.tsx`, 12
tests) drive the *real* services and `apiClient` (only the HTTP transport is
faked at the axios-adapter level): bearer-token attachment, requests without
auth omit the header, register body excludes `role`, booking sends only
`{tickets}`, search params use backend query names, add-seats/cancel URLs,
nested event-summary parsing, and 401 handling (token cleared +
unauthorized event broadcast; silence on 403; backend error body intact on
409 for the UI error helper).

## Isolation evidence

- After full-suite runs, the test database contains **0 users, 0 events,
  0 bookings** (verified by direct count queries).
- The development database is never written by the test suite (pinned test
  DB name; separate connection in `backend/tests/conftest.py`).
- Concurrency tests use a standalone engine/committed rows so transaction
  boundaries behave exactly as in production; they have been run repeatedly
  without flakiness.

## Automated vs manual testing

- **Automated:** everything in the table above.
- **Manual:** exploratory use during development (running the dev servers,
  exercising flows in a browser) informed the fixes, but no manual test
  *results* are claimed as evidence in this report.
- **Browser E2E (Playwright/Cypress): not performed.** Frontend↔backend
  integration is instead covered from both sides by the two contract suites
  described above. A browser-level suite remains a documented limitation
  (see Known limitations in the root README).
