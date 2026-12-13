# Eventora — Screenshot Evidence Checklist

Status: **no screenshots captured yet.** This file is the checklist and the
exact capture procedure. Place genuine captures in `docs/screenshots/` with
the filenames below. Do not substitute placeholder/mock images.

## Prerequisites (genuine run)

From the repository root (PowerShell):

```powershell
docker compose up -d
cd backend; .venv\Scripts\Activate.ps1
alembic upgrade head
python -m uvicorn app.main:app --reload --port 8000
```

In a second terminal:

```powershell
cd frontend
npm run dev
```

Then create data in a browser at `http://localhost:5173`:

1. Register a customer (e.g. `customer@example.com`) and log in — Home,
   Explore, Event details, and My Bookings are login-protected routes.
2. Seed an admin (`python -m scripts.seed_admin`, see root README) and log in
   as admin to create 2–3 events (future dates), one of which you book as the
   customer in step 3.
3. As the customer, book tickets for one event.

## Checklist

| # | File | Page / state | How to reach it | Captured? |
| --- | --- | --- | --- | --- |
| 1 | `01-home.png` | Home page | `/` (login required) | ☐ |
| 2 | `02-explore-events.png` | Explore events with results | `/events` (nav "Explore Events") | ☐ |
| 3 | `03-event-details.png` | Event details | click an event card (`/events/:eventId`) | ☐ |
| 4 | `04-login.png` | Login page | `/login` | ☐ |
| 5 | `05-register.png` | Register page | `/register` | ☐ |
| 6 | `06-booking-confirmation.png` | Booking confirmation / success state | book tickets as customer | ☐ |
| 7 | `07-my-bookings.png` | My Bookings (CONFIRMED, seats decremented) | `/my-bookings` (nav "My Bookings") | ☐ |
| 8 | `08-admin-dashboard.png` | Admin dashboard listing events | login as admin → `/admin` | ☐ |
| 9 | `09-admin-create-edit-event.png` | Admin event create/edit form | admin page → create/edit | ☐ |
| 10 | `10-test-results.png` | Terminal showing passing suites | run commands below, capture output window | ☐ |

For #10, run in `backend/`: `python -m pytest tests -q` and in `frontend/`:
`npm test` — capture the summary lines (111 passed / 67 passed at time of
writing; counts may legitimately differ if the suite grows).

## Notes

- Capture at a consistent window size; crop out anything containing real
  secrets (there should be none on screen — tokens live in `localStorage`,
  not in the DOM).
- If a page differs from this checklist, update the checklist rather than
  staging a fake screen.
