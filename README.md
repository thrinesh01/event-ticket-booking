# Eventora - Event Ticket Booking

Eventora is a full-stack event ticket booking application. Customers browse and
search events, book tickets, and manage their bookings; administrators create
and manage events and seats. The frontend is a React + TypeScript single-page
application; the backend is a FastAPI service backed by PostgreSQL.

## Problem statement

Small event organizers typically publish events and sell tickets through
spreadsheets, chat messages, or manual lists. That creates practical problems:

- Customers cannot see reliable, current availability.
- Seats can be oversold when two people buy at the same time.
- Bookings and cancellations are hard to audit later.
- There is no clear separation between customer and administrator actions.

Eventora addresses these problems with one authenticated system in which
availability is always derived from the database, booking and cancellation
adjust seat counts transactionally, and every booking keeps a price snapshot
so historical records stay correct even if an event's price later changes.

## Objectives

- Let customers discover events by browsing and searching.
- Let authenticated customers book and cancel tickets safely, including under
  concurrent requests (no overselling).
- Let administrators manage events (create, edit, add seats, remove) without
  destroying booking history.
- Keep the frontend and backend contracts explicit and covered by tests, so
  the two halves cannot silently drift apart.

## Features

### Customers

- Register and log in (JWT authentication, Argon2 password hashing).
- Browse all upcoming events and view event details.
- Search and filter events by name, category, and price range; sort by date
  or price.
- Book 1+ tickets for an event; the server prices the booking and snapshots
  the unit price.
- View booking history ("My Bookings"), including the event summary and the
  total paid.
- Cancel a booking (own bookings only); seats are returned to the event
  exactly once.

### Administrators

- Create events with a unique event code, venue, category, date/time, ticket
  price, and available seats.
- Edit event details and prices (existing bookings keep their price snapshot).
- Add seats to an existing event.
- Remove an event (soft delete â€” the event disappears from discovery but its
  bookings remain in history).
- Seeded separately via a CLI script (no public admin registration endpoint).

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router 7, Axios, Tailwind CSS 4 |
| Backend | FastAPI, Uvicorn, Pydantic v2 |
| Database | PostgreSQL (via Docker Compose), SQLAlchemy 2.0, psycopg 3 |
| Migrations | Alembic |
| Auth | JWT (PyJWT), Argon2 (pwdlib) |
| Backend tests | pytest + httpx, real PostgreSQL test database |
| Frontend tests | Vitest + Testing Library (jsdom) |

## Architecture overview

```mermaid
flowchart LR
    subgraph Client["Browser (React + TypeScript)"]
        UI["Pages / components"]
        Ctx["AuthContext<br/>(token in localStorage)"]
        Svc["Services + apiClient<br/>(axios interceptors)"]
        UI --> Svc
        Ctx --> Svc
    end

    subgraph Server["FastAPI backend"]
        API["api/ routers<br/>(auth, events, bookings)"]
        Mid["JWT dependency<br/>+ role checks"]
        Biz["services/<br/>(booking & event rules)"]
        Repo["repositories/<br/>(queries, row locks)"]
        API --> Mid --> Biz --> Repo
    end

    DB[("PostgreSQL<br/>users Â· events Â· bookings")]

    Svc -- "REST /api/v1<br/>Authorization: Bearer JWT" --> API
    Repo --> DB
```

- **Frontend** (`frontend/`): React pages call typed services; a shared
  `apiClient` attaches the JWT, normalizes the base URL, and on `401` clears
  the stored token and broadcasts an unauthorized event so the app logs the
  user out. Other errors pass through untouched so the UI can show the
  backend's message.
- **Backend** (`backend/app/`): routers validate requests with Pydantic
  schemas, authentication/authorization is enforced with JWT dependencies,
  business rules live in `services/`, and all SQL goes through
  `repositories/` on top of SQLAlchemy models.
- **Database**: PostgreSQL is authoritative for availability. Booking runs in
  a transaction that locks the event row (`SELECT ... FOR UPDATE`) before

## Database design

Three tables, created by a single Alembic migration
(`backend/migrations/versions/38cc2f69f0e0_create_users_events_bookings.py`).

### `users`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `name` | VARCHAR(150) | not null |
| `email` | VARCHAR(255) | not null, unique (`uq_users_email`) |
| `password_hash` | VARCHAR(255) | Argon2 hash, never plaintext |
| `role` | ENUM(`CUSTOMER`, `ADMIN`) | default `CUSTOMER` |
| `created_at`, `updated_at` | TIMESTAMPTZ | server defaults |

### `events`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `event_code` | VARCHAR(50) | not null, unique (`uq_events_event_code`) |
| `name`, `venue` | VARCHAR(200) | not null, indexed |
| `category` | VARCHAR(100) | not null, indexed |
| `date_time` | TIMESTAMPTZ | not null, indexed |
| `ticket_price` | NUMERIC(10,2) | check `>= 0` |
| `available_seats` | INTEGER | check `>= 0` |
| `deleted_at` | TIMESTAMPTZ | nullable; set = soft-deleted |
| `created_at`, `updated_at` | TIMESTAMPTZ | server defaults |

### `bookings`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `user_id` | UUID FK â†’ `users.id` (`RESTRICT`) | indexed |
| `event_id` | UUID FK â†’ `events.id` (`RESTRICT`) | indexed |
| `tickets` | INTEGER | check `> 0` |
| `unit_price` | NUMERIC(10,2) | price snapshot at booking time |
| `total_price` | NUMERIC(12,2) | snapshot total |
| `status` | ENUM(`CONFIRMED`, `CANCELLED`) | default `CONFIRMED` |
| `booked_at` | TIMESTAMPTZ | server default |
| `cancelled_at` | TIMESTAMPTZ | nullable; set on cancellation |

Foreign keys use `RESTRICT` so a user or event that has bookings cannot be
hard-deleted out from under its history â€” matching the soft-delete design.

## Authentication and authorization

- Passwords are hashed with Argon2; login issues a signed JWT
  (`Authorization: Bearer <token>`), valid for `ACCESS_TOKEN_EXPIRE_MINUTES`
  (default 30).
- Registration always creates a `CUSTOMER` account â€” the request schema has no
  `role` field, so clients cannot self-promote. The first `ADMIN` is created
  only by the seed script (see below).
- Authorization is enforced server-side on every request:
  - booking, viewing own bookings, and cancelling require a valid token;
  - event creation/editing/seat-adding/deletion additionally require the
    `ADMIN` role;
  - cancellation additionally requires ownership of the booking.
- The frontend stores the token in `localStorage`, attaches it via an axios
  interceptor, and â€” on any `401` â€” clears it and returns the user to the
  logged-out state. `403` responses (authenticated but not allowed) do **not**
  clear the token.

## Booking and cancellation business rules

- A booking request contains only `tickets` (a positive integer). The user is
  taken from the JWT and the price from the event row â€” client-supplied
  prices or user ids are ignored.
- Booking is transactional: the event row is locked with `SELECT ... FOR
  UPDATE`, availability is re-checked inside the lock, seats are decremented,
  and the booking is inserted with `unit_price`/`total_price` snapshots. If
  `tickets > available_seats`, the request fails with `422` and nothing
  changes atomically.
- Booking a soft-deleted event fails; the event also disappears from listing,
  search, and detail endpoints (`404`).
- Cancellation is owner-only, idempotent-safe, and transactional: the booking
  and its event rows are locked, seats are restored exactly once, and
  `status`/`cancelled_at` are recorded. Cancelling an already-cancelled
  booking is rejected rather than restoring seats twice.
- Prices are `Decimal` end to end (`NUMERIC(10,2)`); over the API they are
  serialized as strings (e.g. `"19.99"`), matching the frontend's types.

## Project structure

```text
event-ticket-booking/
â”œâ”€â”€ docker-compose.yml          PostgreSQL for local development
â”œâ”€â”€ .env.example                documented environment template (copy to .env)
â”œâ”€â”€ README.md                   this file
â”œâ”€â”€ docs/
â”‚   â”œâ”€â”€ TEST_REPORT.md          verified test results and coverage
â”œâ”€â”€ prompts/                    original AI conversation exports (see My AI Usage)
â”œâ”€â”€ backend/
â”‚   â”œâ”€â”€ requirements.txt
â”‚   â”œâ”€â”€ alembic.ini
â”‚   â”œâ”€â”€ migrations/
â”‚   â”‚   â”œâ”€â”€ env.py
â”‚   â”‚   â””â”€â”€ versions/           38cc2f69f0e0_create_users_events_bookings.py
â”‚   â”œâ”€â”€ app/
â”‚   â”‚   â”œâ”€â”€ main.py             FastAPI app factory + CORS
â”‚   â”‚   â”œâ”€â”€ api/                routers: auth, events, bookings, protected
â”‚   â”‚   â”œâ”€â”€ core/               settings, security (JWT), dependencies
â”‚   â”‚   â”œâ”€â”€ db/                 engine/session, declarative base
â”‚   â”‚   â”œâ”€â”€ models/             users, events, bookings
â”‚   â”‚   â”œâ”€â”€ repositories/       data access (incl. row-locking queries)
â”‚   â”‚   â”œâ”€â”€ schemas/            Pydantic request/response models
â”‚   â”‚   â””â”€â”€ services/           booking & event business rules
â”‚   â”œâ”€â”€ scripts/
â”‚   â”‚   â””â”€â”€ seed_admin.py       create the first ADMIN user
â”‚   â””â”€â”€ tests/                  pytest suite (incl. frontend-contract tests)
â””â”€â”€ frontend/
    â”œâ”€â”€ package.json            scripts: dev, build, test, lint
    â”œâ”€â”€ vite.config.ts
    â””â”€â”€ src/
        â”œâ”€â”€ main.tsx            entry point + router
        â”œâ”€â”€ context/            AuthContext
        â”œâ”€â”€ services/           apiClient + auth/event/booking services
        â”œâ”€â”€ pages/              Home, Explore, auth, bookings, admin
        â”œâ”€â”€ components/         ui/, events/, admin/, layout/
        â”œâ”€â”€ types/              shared API types
        â”œâ”€â”€ utils/              error-message helper
        â””â”€â”€ __tests__/          Vitest suites
```

  checking and decrementing seats, so concurrent bookings are serialized and
  an event can never be oversold. Events are soft-deleted (`deleted_at`)
  rather than hard-deleted, preserving booking history.


## Prerequisites

- **Python 3.11+** with `pip` (backend).
- **Node.js 20+** with `npm` (frontend).
- **Docker Desktop** (Windows: WSL 2 backend recommended) for PostgreSQL â€”
  or any PostgreSQL 16 reachable at the URL in `.env`.
- Windows-friendly: all commands below are given for PowerShell; the
  macOS/Linux equivalents are noted where they differ.

## Environment configuration

Copy the template and fill in your own values:

```powershell
copy .env.example .env
```

One root `.env` is read by Docker Compose, the backend, and the test suite
(both resolve it relative to the repository root, so the working directory
does not matter). Key variables:

| Variable | Required | Purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | yes | PostgreSQL container password (Compose) |
| `DATABASE_URL` | yes | backend connection string |
| `TEST_DATABASE_URL` | yes (tests) | test DB; name must be `event_ticket_booking_test_db` |
| `JWT_SECRET_KEY` | yes | signs access tokens â€” use a long random value |
| `JWT_ALGORITHM` | no | default `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | default `30` |
| `FRONTEND_ORIGIN` | no | CORS origin, default `http://localhost:5173` |

Generate a JWT secret with:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

`POSTGRES_DB`/`POSTGRES_USER` are hard-coded in `docker-compose.yml`; the
`.env.example` lists them only as the reference the URLs must agree with.
Never commit a real `.env` (it is git-ignored).

## Docker / PostgreSQL setup

```powershell
# from the repository root:
docker compose up -d          # starts PostgreSQL on localhost:5432
docker compose ps             # confirm the container is running
```

Create the separate test database once (the suite refuses to run against any
other database name, so tests can never touch development data):

```powershell
docker exec event-ticket-booking-db psql -U event_ticket_user -c "CREATE DATABASE event_ticket_booking_test_db;"
```

Stop with `docker compose down` (add `-v` only if you also want to wipe the
development database volume).

## Database migrations

From `backend/`, with the database running and `.env` in place:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1      # PowerShell; on Windows cmd use .venv\Scripts\activate.bat
pip install -r requirements.txt
alembic upgrade head
```

Verify with `alembic current` (should print `38cc2f69f0e0 (head)`).

## Admin seed

There is deliberately no public endpoint to create an admin. The seed script
reads `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` from the **process
environment** (not from `.env`), then creates the admin through the
application's own service layer:

```powershell
cd backend
$env:ADMIN_NAME = "Eventora Admin"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "a-strong-password"
python -m scripts.seed_admin
Remove-Item Env:ADMIN_PASSWORD   # optional hygiene
```

Re-running with an existing email fails cleanly with
`ValueError: An account with this email already exists` and changes nothing.

## Backend startup

```powershell
cd backend
.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --port 8000
```

The API is served at `http://localhost:8000`; interactive docs at
`http://localhost:8000/docs`. `GET /health` returns `{"status": "ok"}`.

## Frontend startup

```powershell
cd frontend
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173`. The frontend calls the
backend directly (no dev proxy): `apiClient` uses `VITE_API_BASE_URL` from
`frontend/.env` if set, otherwise `http://localhost:8000` (see
`frontend/.env.example`). The backend's CORS allows the Vite origin
(`FRONTEND_ORIGIN`, default `http://localhost:5173`).

## Tests

Backend (requires the test database â€” see Docker setup above):

```powershell
cd backend
python -m pytest tests -q
```

Frontend:

```powershell
cd frontend
npm test            # Vitest, single run
npm run build       # tsc -b && vite build (includes type checking)
```

Current verified results â€” backend **111 passed**, frontend **67 passed**,
TypeScript check and production build passing â€” plus what the suites cover,
are documented in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

## API endpoint summary

Base path `/api/v1`. Auth column: `user` = any valid JWT, `admin` = JWT +
ADMIN role, `â€”` = public.

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `POST /auth/register` | â€” | create customer account |
| `POST /auth/login` | â€” | obtain JWT access token |
| `GET /auth/me` | user | current user profile |
| `GET /events/` | â€” | list upcoming events |
| `GET /events/search` | â€” | search/filter/sort (`name`, `category`, `min_price`, `max_price`, `sort_by`, `sort_order`) |
| `GET /events/{event_id}` | â€” | event detail |
| `POST /events/` | admin | create event |
| `PUT /events/{event_id}` | admin | edit event |
| `DELETE /events/{event_id}` | admin | soft-delete event |
| `POST /events/{event_id}/add-seats` | admin | increase `available_seats` |
| `POST /bookings/{event_id}` | user | book tickets (`{"tickets": n}`) |
| `GET /bookings/me` | user | own booking history (nested event summary) |
| `POST /bookings/{booking_id}/cancel` | user (owner) | cancel booking, restore seats |
| `GET /health` | â€” | `{"status": "ok"}` |

Errors use FastAPI's `{"detail": ...}` envelope.

- Business errors return a string detail, for example
  `{"detail": "Event not found"}`.
- HTTP 422 request-schema validation errors return an array of
  validation details, for example `{"detail": [...]}`.

## Known limitations

- **No payments** â€” bookings record a price snapshot but no money moves; this
  is a booking-management system, not a checkout.
- **Built-in events only** â€” administrators create events through the admin
  UI/API; there is no public event-submission flow for organizers.
- **No email notifications** â€” confirmations are visible in-app only.
- **Single-page token storage** â€” the JWT lives in `localStorage`, which is
  acceptable for this scope but would be hardened (httpOnly cookies) for
  production.
- **No refresh tokens** â€” access tokens last 30 minutes by default; expiry
  logs the user out (the client handles `401` accordingly).
- **Browser E2E not automated** â€” frontendâ†”backend integration is covered by
  two complementary contract suites (real backend over HTTP-JSON in Python;
  real client interceptors against a fake transport in TypeScript) rather
  than a browser-driven test. See `docs/TEST_REPORT.md`.
- **Local-dev secrets** â€” `.env.example` placeholders are for local
  development only; always supply real values through a secrets manager in
  any deployed environment.

## My AI Usage

This project was developed with AI assistance from **ChatGPT** and **Cline**.
This section describes, honestly, what the AI tools did and what remained the
developer's responsibility.

### How AI helped

- **Planning:** breaking the work into phased, verifiable increments
  (models â†’ auth â†’ events â†’ bookings â†’ admin â†’ frontend â†’ integration â†’
  documentation), each ending in test runs before moving on.
- **Implementation:** first drafts of models, schemas, routers, services,
  repositories, React pages/components, and configuration; the seeded-admin
  script; and the Alembic migration.
- **Debugging:** root-causing failures such as tests silently sharing one
  transaction, a cleanup that rolled back on session close, and
  working-directory-relative `.env` resolution â€” in each case the AI proposed
  a hypothesis and a diagnostic, and the fix was applied only after the
  evidence confirmed it.
- **Testing:** the pytest and Vitest suites, including the Phase 8.3
  frontendâ†”backend contract tests (15 backend + 12 frontend) that replay
  real browser payloads through the real API and drive the real axios
  interceptors.
- **Documentation:** this README, the environment template, and the test
  report/checklist under `docs/`.

### What the developer reviewed and decided

- Architecture and feature scope (layered backend: api â†’ services â†’
  repositories; soft delete over hard delete; server-side pricing; row-level
  locking for bookings) â€” proposed with AI help, chosen and owned by the
  developer.
- Every behaviour change was accepted only with passing tests: no phase was
  committed on the basis of "it looks right".
- Test-isolation and environment fixes were reviewed against their actual
  root causes before being applied, and production business logic was left
  untouched where the fault turned out to be in test code.
- The final verdict on what ships: commits were made in small, descriptive
  steps preserving the full history.

### What was learned

- That integration bugs usually live at the seams (serialization, error
  shapes, auth expiry) rather than inside either codebase alone â€” hence
  contract tests that replay browser-exact payloads.
- That shared-transaction test fixtures can mask exactly the concurrency
  behaviour they exist to verify, and that a missing `commit()` can make a
  "cleanup" silently do nothing.
- That documentation is only trustworthy when every command in it has been
  run against the real files â€” the standard applied to this README.

### How correctness was checked

- **Automated tests:** Backend 111 passed, frontend 67 passed, TypeScript clean, and production build passing (details in `docs/TEST_REPORT.md`). This includes concurrency tests for overselling/cancellation races and database-isolation checks (0 residue in the test database after runs, development database untouched).
- **Code review:** Each phase's diff was reviewed before committing. The integration audit mapped frontend API calls to backend endpoints, and suspected mismatches were verified against the API before tests were written.
- **Honesty boundaries:** AI-generated suggestions were treated as drafts, not facts. Behaviour that was not verified through browser-level end-to-end testing is documented as a limitation in this repository.

### Original AI conversations

Public share links to the assessment-related ChatGPT conversations are provided in the `prompts/chatgpt/` directory.

These links preserve access to the original conversations rather than reconstructed or summarized transcripts. Cline conversation transcripts have not been included because complete original transcripts have not yet been recovered.

Any original conversation material added to this repository is intended to remain unedited, except for permitted redaction of sensitive information. No fabricated AI conversation history has been created.
