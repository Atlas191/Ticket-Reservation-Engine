# Ticket Reservation Engine

A backend that lets many people book seats at the same time without two people ever getting the same seat.

Think BookMyShow or IRCTC Tatkal: you pick a seat, the app says "you have 10 minutes to pay", and the seat is yours while you pay. If you pay, it is booked. If you don't, it goes back on sale.

**Stack:** FastAPI · SQLAlchemy 2.0 (sync) · PostgreSQL 18 · Alembic · Redis 7 · pytest · Docker Compose · uv · Vanilla HTML/CSS/ES Modules (zero-dependency frontend)

## Results

| What | Result |
|---|---|
| 100 simultaneous requests for one seat (real HTTP, running container) | **1 booking, 99 conflicts, 0 double bookings**, p95 314 ms |
| 200 simultaneous requests for one seat | **1 booking, 199 conflicts, 0 double bookings**, p95 491 ms |
| In-process concurrency test (50 threads) | 1 × `201`, 49 × `409`, passed 10 / 10 runs |
| Test suite | 29 tests (auth failures, 401/403/404/409/422/429, expiry, webhooks, payment simulator, idempotent seed, concurrency) |
| `GET /bookings/me` on 100k bookings | Seq Scan + Sort **2.50 ms** → Index Scan Backward **0.10 ms** |
| Seat map on 100k seats | Seq Scan **2.75 ms** (743 pages) → Index Scan **0.11 ms** (9 pages) |

The index timings were measured on synthetic data (100k seats, 100k bookings) loaded with `generate_series`, using `EXPLAIN ANALYZE` (details below).

## Features

- Register and log in with JWT. Two roles: `user` and `admin`.
- Admins create events and their seats. Users list events (paginated) and view a seat map.
- Hold 1 to 6 seats of one event in a single request. All seats are held or none are.
- A seat can never be held or booked by two users at once, even under heavy concurrency.
- Holds last 10 minutes (configurable), then the seat is available again. Users can cancel their own hold.
- Simulated payment: `POST /bookings/{id}/pay` returns a reference, and a signed webhook confirms it. An optional env-flagged dev/demo simulator (`POST /bookings/{id}/simulate-payment`, off/`404` by default via `ENABLE_PAYMENT_SIMULATOR=false`) runs the same `process_payment_webhook` state machine on the caller's own `HELD` booking.
- The webhook is HMAC-verified and idempotent. A payment that arrives after the hold expired becomes `REFUND_REQUIRED` and never double-books a seat.
- Per-user rate limit on the hold endpoint (`429` with `Retry-After`), backed by Redis.
- Structured JSON logs for every request and every important event.
- Zero-dependency frontend (`frontend/`) with an interactive hold & 409-race sandbox on the landing page, live row-by-row seat map, `mm:ss` hold countdowns, 4-second toast progress indicators, bookings management, and admin event creation.

Out of scope: a real payment gateway, emails.

## Architecture

```mermaid
flowchart LR
    C[Client: Frontend UI / Swagger / curl] -->|HTTP + JWT| API
    P[Payment provider] -->|signed webhook| API
    subgraph API[FastAPI app]
        R[Routers] --> S[Services]
        W[Expiry sweeper loop]
    end
    S -->|rows + locks| PG[(PostgreSQL)]
    W -->|tidy expired holds| PG
    S -->|rate-limit counters| RD[(Redis)]
```

Layering rule: routers only handle HTTP, services hold the business logic (including the locking code), and models only describe tables.

## Data model

```mermaid
erDiagram
    USERS ||--o{ EVENTS : creates
    USERS ||--o{ BOOKINGS : makes
    EVENTS ||--o{ SEATS : has
    EVENTS ||--o{ BOOKINGS : "booked for"
    BOOKINGS |o--o{ SEATS : holds

    USERS {
        int id PK
        string email UK
        string password_hash
        string role
        datetime created_at
    }
    EVENTS {
        int id PK
        string name
        string venue
        datetime starts_at
        int created_by FK
    }
    SEATS {
        int id PK
        int event_id FK
        string label
        decimal price
        string status
        int booking_id FK
        datetime hold_expires_at
    }
    BOOKINGS {
        int id PK
        int user_id FK
        int event_id FK
        string status
        decimal total_amount
        datetime expires_at
        string payment_ref UK
        datetime created_at
    }
    WEBHOOK_EVENTS {
        int id PK
        string provider_event_id UK
        json payload
        datetime received_at
    }
```

Constraints and indexes: `UNIQUE (event_id, label)` on seats, index `(event_id, status)` on seats, index `(user_id, created_at)` on bookings, unique `payment_ref`, unique `provider_event_id`.

### Booking lifecycle

```mermaid
stateDiagram-v2
    [*] --> HELD: hold seats
    HELD --> CONFIRMED: webhook arrives before expiry
    HELD --> CANCELLED: user cancels
    HELD --> EXPIRED: sweeper
    HELD --> REFUND_REQUIRED: webhook arrives after expiry
    EXPIRED --> REFUND_REQUIRED: late webhook
    CANCELLED --> REFUND_REQUIRED: late webhook
```

Seat status is `AVAILABLE`, `HELD` or `BOOKED`.

## Quick start

Requirements: Docker Desktop. For running tests and the load test you also need [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/Atlas191/Ticket-Reservation-Engine.git
cd Ticket-Reservation-Engine

cp .env.example .env
# edit .env and replace the "change-me" values (see below)

docker compose up -d --build
docker compose exec api python -m scripts.seed
```

- API docs (Swagger): http://localhost:8000/docs
- Health check: `curl localhost:8000/health` → `{"app":"ok","db":"ok","redis":"ok"}`
- Migrations run automatically when the `api` container starts.
- The seed creates an admin (`admin@example.com` / `admin12345`), a demo user (`demo@example.com` / `demo12345`), 4 events, and pre-booked (`BOOKED`) seats (safe to run multiple times).

Generate secrets with `openssl rand -hex 32`. Use a different value for `JWT_SECRET` and `WEBHOOK_SECRET`.

### Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Database credentials (used by the `db` container) |
| `DATABASE_URL` | Used when running tools on your machine. Inside Docker, compose overrides the host with `db` |
| `REDIS_URL` | Same idea for Redis |
| `JWT_SECRET` | Signs access tokens |
| `WEBHOOK_SECRET` | Shared secret for the payment webhook signature |
| `HOLD_MINUTES` | Hold duration (default `10`) |
| `HOLD_RATE_LIMIT` | Hold requests per minute per user (default `10`) |
| `JWT_EXPIRE_MINUTES` | Token lifetime (default `60`) |
| `CORS_ORIGINS` | Comma-separated browser origins allowed by `CORSMiddleware` (e.g. `http://localhost:5500,http://127.0.0.1:5500,http://[::]:5500,http://localhost:8080`) |
| `ENABLE_PAYMENT_SIMULATOR` | Enable `POST /bookings/{id}/simulate-payment` for local/demo use (default `false`, returns `404` when disabled) |

Postgres is published on host port `5433` (not 5432) so it does not clash with a local Postgres.

## API

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/health` | public | App, DB and Redis status (`503` if one is down) |
| POST | `/auth/register` | public | Create an account |
| POST | `/auth/login` | public | Get a JWT (form fields: `username` is the email, `password`) |
| GET | `/me` | user | Return the authenticated user's `id`, `email`, and `role` |
| GET | `/admin-only` | admin | Diagnostic admin check |
| POST | `/events` | admin | Create an event with its seats |
| GET | `/events?skip=0&limit=10` | user | List events (paginated) |
| GET | `/events/{id}/seats` | user | Seat map with status |
| POST | `/events/{id}/holds` | user | Hold 1 to 6 seats (rate limited) |
| DELETE | `/bookings/{id}` | user | Cancel your own hold |
| POST | `/bookings/{id}/pay` | user | Start the simulated payment, returns `payment_ref` |
| POST | `/bookings/{id}/simulate-payment` | user | Optional demo simulator (`ENABLE_PAYMENT_SIMULATOR=true`, `404` when disabled) |
| POST | `/webhooks/payment` | provider | Signed payment confirmation |
| GET | `/bookings/me` | user | Your bookings, newest first |

### Try it with curl

Requires `jq` for the token extraction.

```bash
# 1. log in as the seeded admin
ADMIN=$(curl -s -X POST localhost:8000/auth/login \
  -d "username=admin@example.com&password=admin12345" | jq -r .access_token)

# 2. register and log in as a normal user
curl -s -X POST localhost:8000/auth/register -H "Content-Type: application/json" \
  -d '{"email":"asha@example.com","password":"password123"}'
USER=$(curl -s -X POST localhost:8000/auth/login \
  -d "username=asha@example.com&password=password123" | jq -r .access_token)

# 3. admin creates an event (5 rows x 10 seats)
curl -s -X POST localhost:8000/events -H "Authorization: Bearer $ADMIN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Coldplay Live","venue":"DY Patil Stadium, Mumbai","starts_at":"2027-03-01T19:00:00Z","rows":5,"seats_per_row":10,"price":500}'

# 4. user lists events and views the seat map
curl -s "localhost:8000/events?skip=0&limit=10" -H "Authorization: Bearer $USER"
curl -s localhost:8000/events/1/seats -H "Authorization: Bearer $USER"

# 5. hold two seats (a second user asking for the same seat gets 409)
curl -s -X POST localhost:8000/events/1/holds -H "Authorization: Bearer $USER" \
  -H "Content-Type: application/json" -d '{"seat_ids":[1,2]}'

# 6. start the payment, copy the payment_ref from the reply
curl -s -X POST localhost:8000/bookings/1/pay -H "Authorization: Bearer $USER"

# 7. act as the payment provider: send a signed webhook
SECRET=$(grep WEBHOOK_SECRET .env | cut -d= -f2)
BODY='{"provider_event_id":"evt_1","payment_ref":"PASTE_PAYMENT_REF","status":"succeeded"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $2}')
curl -s -X POST localhost:8000/webhooks/payment \
  -H "Content-Type: application/json" -H "X-Signature: $SIG" -d "$BODY"
# {"status":"CONFIRMED"}   (send it again: {"status":"Already Processed"})

# 8. see your bookings
curl -s localhost:8000/bookings/me -H "Authorization: Bearer $USER"
```

Use a new `provider_event_id` for every different webhook message. Re-sending the same one is treated as a duplicate on purpose.

## How it works

**Postgres is the source of truth.** Seat state lives in Postgres with a `hold_expires_at` column. Redis is only a helper (rate limiting), because key expiry in Redis does not reliably trigger actions, so correctness must not depend on it.

### Holding seats without double bookings

Inside one transaction, `hold_seats`:

1. de-duplicates and sorts the requested seat ids,
2. runs `SELECT ... WHERE id IN (...) AND event_id = ? ORDER BY id FOR UPDATE`,
3. rolls back with `409` if any seat is not holdable,
4. otherwise marks the seats `HELD`, creates a booking with `expires_at = now + 10 min`, and commits.

- **`FOR UPDATE`:** the second request for the same seat waits for the first transaction to finish, then sees the seat as taken and gets `409`.
- **Locking in sorted order:** two users asking for overlapping seats always lock in the same order, so they cannot deadlock each other.
- **All or nothing:** one bad seat rolls back the whole request, so no seat is left half-held.

### Expiry: lazy first, sweeper second

A seat counts as available if it is `AVAILABLE`, or if it is `HELD` and `hold_expires_at` is in the past. That check happens inside the locked transaction, so correctness never depends on a background job. The seat map applies the same rule when it reads.

A small sweeper loop (every 30 seconds, started in the app's lifespan) only tidies the data: it flips expired bookings to `EXPIRED` and frees their seats. It uses `FOR UPDATE SKIP LOCKED`, so it never waits on a booking someone is working on, and it only frees seats that still carry that booking's id, so it can never free a seat another user has since taken. If the database is down, the sweeper logs the error and tries again on the next cycle.

### The payment webhook

1. Read the raw body and verify the `X-Signature` header (HMAC-SHA256, compared with `hmac.compare_digest`). A wrong signature returns `401`. The secret never travels, only the signature does.
2. Insert the provider's event id into `webhook_events` (unique). A duplicate raises `IntegrityError` and returns "Already Processed". The insert and the booking update share one transaction, so a crash in the middle rolls both back and the provider's retry still works.
3. Lock the booking row. If the provider status is not `succeeded`, record the event and ignore it.
4. If the booking is `HELD` and not expired: seats become `BOOKED`, booking becomes `CONFIRMED`.
5. Otherwise (late payment): free only the seats that still carry this booking's id, and mark the booking `REFUND_REQUIRED`. Another user's seat is never touched.

### Rate limiting

A fixed-window counter per user in Redis: `INCR rl:hold:<user_id>`, with a 60-second timer set only on the first request (`EXPIRE ... NX`). Above the limit the endpoint returns `429` with a `Retry-After` header. If Redis is down the limiter fails open and bookings keep working, because Postgres already guarantees correctness.

### Logging

Every request logs one JSON line (`method`, `path`, `status`, `ms`). Business events (`seats_held`, `booking_cancelled`, `payment_confirmed`, `refund_required`, `holds_expired`, `rate_limited`) log their own lines. Passwords, tokens and secrets are never logged.

## Performance proof

Indexes were checked with `EXPLAIN ANALYZE` on 100,000 seats and 100,000 bookings of synthetic data. Each index was dropped and the query re-run to get the "before" number, then restored.

| Query | Without index | With index |
|---|---|---|
| `SELECT ... FROM bookings WHERE user_id = ? ORDER BY created_at DESC` | Seq Scan + Sort, 938 pages, **2.50 ms** | Index Scan Backward on `ix_bookings_user_created`, 45 pages, **0.10 ms** |
| `SELECT ... FROM seats WHERE event_id = ? ORDER BY id` | Seq Scan, 743 pages, **2.75 ms** | Index Scan on `ix_seats_event_status`, 9 pages, **0.11 ms** |

The gap looks small in milliseconds because the data fits in memory. The sequential scan grows with the table, while the index lookup barely changes.

## Load test

`scripts/load_test.py` creates N users, then makes all of them request the same seat at the same instant (a barrier releases every thread together) against the running container, and reports the result.

```bash
uv sync
uv run python -m scripts.load_test --users 100
```

```
100 simultaneous requests for seat 2
  201 Created : 1
  409 Conflict: 99
  other       : 0  {}
Seat 2 status afterwards: HELD
Double bookings: 0
Latency ms: p50=285  p95=314  max=317
Wall time: 0.41s
RESULT: PASS
```

**Bug found by the load test:** the first run with 100 users returned 39 `500` errors after 30 seconds. The locking was correct, but SQLAlchemy's default pool (15 connections) was exhausted: each request held a connection while waiting for a worker thread. The fix was to size the pool and to release the connection right after the auth lookup.

## Tests

```bash
uv sync
docker compose up -d        # the tests use the Postgres container on port 5433
uv run pytest -v
```

- Tests run against a separate `ticketdb_test` database (created automatically) and a separate Redis database (`/1`). `conftest.py` refuses to run if the connection points at any other database.
- The suite covers: auth failures (`401`, `403`), validation (`422`), conflicts (`409`), not found (`404`), the rate limit (`429`), expiry and cancel, the all-or-nothing hold, duplicate / late / badly signed / failed webhooks, env-flagged payment simulator gating & late-payment handling, idempotent seeding, and a 50-thread concurrency test.

## Project layout

```
main.py                  FastAPI app, CORS, router wiring, request logging, lifespan
app/
  deps.py                get_current_user, require_admin
  expiry_cleaner.py      sweeper loop
  core/                  config, security (hashing, JWT, HMAC), redis client, rate limit, logging
  db/                    declarative base, engine + session
  models/tables.py       SQLAlchemy models
  schemas/data_models.py Pydantic request / response models
  routers/               auth, event, bookings, webhooks
  services/              auth, event, booking, payment logic (including the locking code)
alembic/                 migrations
frontend/                Zero-dependency HTML/CSS/ES-module web client
  docs/API_REFERENCE.md  Verified endpoint & schema reference
  css/                   tokens (OKLCH light/dark), base, components, pages
  js/                    api client, pub/sub store, hash router, modals/toasts, pages
scripts/                 seed.py, load_test.py
tests/                   pytest suite (29 tests)
Dockerfile
docker-compose.yml       api + postgres + redis
```

## Limitations and what I would do at 10x traffic

- **One hot seat is a serial queue by design.** Requests for the same seat wait on one row lock. That is correct behaviour, but a very popular seat becomes the bottleneck, so I would add a virtual waiting room in front of the sale.
- **Database connections run out first.** Each request holds a connection, so I would add PgBouncer and size pools deliberately, then scale API replicas.
- **The sweeper runs inside every API process.** `SKIP LOCKED` keeps several copies from clashing, but at scale it should be its own worker.
- **Migrations run on container start.** That is fine for one container. With many replicas they should run as a separate release step.
- **The rate limiter is a fixed window,** so a user can burst at a window boundary. A sliding window or token bucket would smooth it.
- **Webhook replay protection** relies on the unique event id only. A signed timestamp would also reject old captured messages.
- **The payment provider is simulated.** A real gateway would also need refunds for `REFUND_REQUIRED` bookings.

## Frontend

A zero-dependency HTML/CSS/ES-module client lives in `frontend/`:

- **Landing page:** Centered hero with an interactive hold & `409`-conflict sandbox before login.
- **Events & live seat map:** Paginated events (`#/events`), row-by-row seat selection up to 6 seats (`#/events/:id`), auto-refresh every 12s while visible, and clean `409` / `429` recovery.
- **Bookings & payment:** Live `mm:ss` hold countdowns (`#/bookings`), status explanations for all 5 booking states, cancellation confirmation modal, `4s` toast progress bars, and optional one-click payment simulation when `ENABLE_PAYMENT_SIMULATOR=true`.
- **Admin:** Event & seat generation (`#/admin`) for admin accounts; shows logged-in user email in the header and live service health (`app`, `db`, `redis`) in the footer.

```bash
cd frontend
python3 -m http.server 5500
```

Open `http://localhost:5500` (or `http://[::]:5500`). Ensure `CORS_ORIGINS` in `.env` includes the origin you open in the browser, and run `docker compose up -d api` after changing `.env` (for example, to toggle `ENABLE_PAYMENT_SIMULATOR=true`). See [frontend/README.md](frontend/README.md) for deployment config (`frontend/env.js`) and troubleshooting.

## Roadmap

- Deploy to Render / Cloudflare Pages
- Seat-map caching in Redis
