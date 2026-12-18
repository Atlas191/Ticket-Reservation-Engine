# Backend API Reference

Verified directly against the backend source code (`main.py`, `app/routers/`, `app/services/`, `app/schemas/data_models.py`, `app/deps.py`, `app/core/`) and `GET /openapi.json` on `http://localhost:8000`.

---

## Global Conventions

### Base URL & CORS
- Default local server: `http://localhost:8000`
- `CORSMiddleware` is configured in `main.py` using `settings.cors_origins` (`CORS_ORIGINS`, comma-separated):
  - `allow_credentials=False`
  - `allow_methods=["GET", "POST", "DELETE", "OPTIONS"]`
  - `allow_headers=["Authorization", "Content-Type"]`
  - `expose_headers=["Retry-After"]`

### Authentication (`Authorization: Bearer <token>`)
- JWT signed with `HS256` (`app/core/security.py`).
- Payload claims: `sub` (stringified integer `user.id`), `role` (`"user"` or `"admin"`), `exp` (UTC timestamp, default `JWT_EXPIRE_MINUTES=60`).
- No refresh endpoint and no logout endpoint.
- Common auth errors on any protected endpoint (`app/deps.py`):
  - `401` `{"detail": "Not authenticated"}` — missing or malformed `Authorization: Bearer ...` header (FastAPI `OAuth2PasswordBearer`).
  - `401` `{"detail": "Invalid or expired token"}` — JWT decode/signature/expiry/claim failure.
  - `401` `{"detail": "User not found"}` — valid token whose `sub` user no longer exists in DB.
  - `403` `{"detail": "Admin only"}` — valid user token where `role != "admin"` on `require_admin` routes.

### Validation Error Shape (`422`)
FastAPI/Pydantic validation errors return HTTP `422`:
```json
{
  "detail": [
    {
      "type": "string_too_short",
      "loc": ["body", "password"],
      "msg": "String should have at least 8 characters",
      "input": "123",
      "ctx": { "min_length": 8 }
    }
  ]
}
```
All other application errors return `{"detail": "<message>"}`.

### Data Types & Serialization
- **Money (`Decimal`):** `SeatOut.price` and `BookingOut.total_amount` are serialized as strings (e.g., `"500.00"`). `EventCreate.price` accepts a JSON number or numeric string (`> 10`, max 10 digits total, 2 decimal places).
- **Datetimes (`EventOut.starts_at`, `BookingOut.expires_at`):** Standard ISO 8601 UTC datetime strings with timezone (e.g., `"2027-01-04T17:03:22.123456Z"`). Parse directly with `Date` / `Intl.DateTimeFormat` and display in the user's local timezone.

---

## Endpoints

### 1. Health Check
- **Method & Path:** `GET /health`
- **Auth:** None
- **Request:** None
- **Success Response (`200 OK`):**
  ```json
  {
    "app": "ok",
    "db": "ok",
    "redis": "ok"
  }
  ```
- **Error Responses:**
  - `503 Service Unavailable`: Same JSON shape, with `"down"` for `"db"` and/or `"redis"` if `SELECT 1` or `redis_client.ping()` fails.

---

### 2. Register User
- **Method & Path:** `POST /auth/register`
- **Auth:** None
- **Request Body (`application/json` — `RegisterIn`):**
  - `email`: `string` (`EmailStr`, valid email address, required)
  - `password`: `string` (min length `8`, max length `72`, required)
- **Success Response (`201 Created` — `UserOut`):**
  ```json
  {
    "id": 2,
    "email": "user@example.com",
    "role": "user"
  }
  ```
- **Error Responses:**
  - `409 Conflict`: `{"detail": "Email already exist"}`
  - `422 Unprocessable Entity`: Pydantic validation error (`detail` array).

---

### 3. Log In
- **Method & Path:** `POST /auth/login`
- **Auth:** None
- **Request Body (`application/x-www-form-urlencoded` — `OAuth2PasswordRequestForm`):**
  - `username`: `string` (the user's email, required)
  - `password`: `string` (required)
  - Optional OAuth2 fields (`grant_type`, `scope`, `client_id`, `client_secret`) are not needed by the client.
- **Success Response (`200 OK` — `TokenOut`):**
  ```json
  {
    "access_token": "<jwt>",
    "token_type": "bearer"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `{"detail": "Incorrect email or password"}`
  - `422 Unprocessable Entity`: Missing `username` or `password` form field (`detail` array).

---

### 4. Current User Profile (Diagnostic / Auth Check)
- **Method & Path:** `GET /me`
- **Auth:** User (`Bearer` token via `get_current_user`)
- **Request:** None
- **Success Response (`200 OK`):**
  ```json
  {
    "id": 2,
    "email": "user@example.com",
    "role": "user"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.

---

### 5. Admin Check (Diagnostic)
- **Method & Path:** `GET /admin-only`
- **Auth:** Admin (`Bearer` token via `require_admin`)
- **Request:** None
- **Success Response (`200 OK`):**
  ```json
  { "ok": true }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `403 Forbidden`: `{"detail": "Admin only"}`.

---

### 6. Create Event
- **Method & Path:** `POST /events`
- **Auth:** Admin (`require_admin`)
- **Request Body (`application/json` — `EventCreate`):**
  - `name`: `string` (min length `5`, max length `100`, required; trimmed with `.strip()` on save, compared case-insensitively for uniqueness)
  - `venue`: `string` (min length `5`, max length `150`, required)
  - `starts_at`: `string` (ISO 8601 datetime, required; backend does not reject past dates)
  - `rows`: `integer` (`1 <= rows <= 20`, required; maps to `A` through `T`)
  - `seats_per_row`: `integer` (`5 <= seats_per_row <= 50`, required; numbers `1..seats_per_row`)
  - `price`: `number | string` (`Decimal > 10`, max 10 digits, max 2 decimal places, required)
- **Success Response (`201 Created` — `EventOut`):**
  ```json
  {
    "id": 1,
    "name": "Coldplay Live",
    "venue": "DY Patil Stadium, Mumbai",
    "starts_at": "2027-01-04T17:03:22.123456Z"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `403 Forbidden`: `{"detail": "Admin only"}`.
  - `409 Conflict`: `{"detail": "event with the name already exist"}`
  - `422 Unprocessable Entity`: Validation error (`detail` array).

---

### 7. List Events (Paginated)
- **Method & Path:** `GET /events`
- **Auth:** User (`get_current_user`)
- **Query Parameters:**
  - `skip`: `integer` (`>= 0`, default `0`)
  - `limit`: `integer` (`1 <= limit <= 100`, **default `1`** — always pass explicitly)
- **Success Response (`200 OK` — `EventPage`):**
  Ordered by `Event.starts_at` ascending.
  ```json
  {
    "items": [
      {
        "id": 1,
        "name": "Coldplay Live",
        "venue": "DY Patil Stadium, Mumbai",
        "starts_at": "2027-01-04T17:03:22.123456Z"
      }
    ],
    "total": 1,
    "skip": 0,
    "limit": 10
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `422 Unprocessable Entity`: Invalid `skip` or `limit` (`detail` array).

---

### 8. Get Event Seat Map
- **Method & Path:** `GET /events/{event_id}/seats`
- **Auth:** User (`get_current_user`)
- **Path Parameters:**
  - `event_id`: `integer` (required)
- **Success Response (`200 OK` — `list[SeatOut]`):**
  Ordered by `Seat.id` ascending. Expired `HELD` seats (`hold_expires_at < now`) are computed as `"AVAILABLE"` even before the background sweeper runs.
  ```json
  [
    {
      "id": 1,
      "label": "A1",
      "price": "500.00",
      "status": "AVAILABLE"
    }
  ]
  ```
  Possible `status` values: `"AVAILABLE"`, `"HELD"`, `"BOOKED"`.
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `404 Not Found`: `{"detail": "event not found....."}`
  - `422 Unprocessable Entity`: Invalid `event_id` (`detail` array).

---

### 9. Hold Seats
- **Method & Path:** `POST /events/{event_id}/holds`
- **Auth:** User (`get_current_user`) + per-user Redis rate limit (`HOLD_RATE_LIMIT=10` requests per 60s window; all authenticated calls count, including 404/409 attempts; fails open if Redis is down).
- **Path Parameters:**
  - `event_id`: `integer` (required)
- **Request Body (`application/json` — `HoldIn`):**
  - `seat_ids`: `array[integer]` (min items `1`, max items `6`, required; backend deduplicates via `set(seat_ids)`)
- **Success Response (`201 Created` — `BookingOut`):**
  ```json
  {
    "id": 12,
    "event_id": 1,
    "status": "HELD",
    "total_amount": "1000.00",
    "expires_at": "2026-12-05T17:46:57.123456Z"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `404 Not Found`:
    - `{"detail": "There is no such event"}` (event missing)
    - `{"detail": "Seats not Availabe in the event"}` (one or more `seat_ids` missing or belong to a different event)
  - `409 Conflict`: `{"detail": "Seat not Available"}` (one or more requested seats are `BOOKED` or actively `HELD`; all-or-nothing rollback; conflicting IDs are not enumerated in the response).
  - `422 Unprocessable Entity`: Invalid `event_id` or `seat_ids` outside `1..6` (`detail` array).
  - `429 Too Many Requests`: `{"detail": "Too many hold requests, slow down"}` with response header `Retry-After: <seconds>`.

---

### 10. List My Bookings
- **Method & Path:** `GET /bookings/me`
- **Auth:** User (`get_current_user`)
- **Request:** None
- **Success Response (`200 OK` — `list[BookingOut]`):**
  Ordered by `Booking.created_at` descending, capped at 50 rows.
  ```json
  [
    {
      "id": 12,
      "event_id": 1,
      "status": "HELD",
      "total_amount": "1000.00",
      "expires_at": "2026-12-05T17:46:57.123456Z"
    }
  ]
  ```
  Possible `status` values: `"HELD"`, `"CONFIRMED"`, `"EXPIRED"`, `"CANCELLED"`, `"REFUND_REQUIRED"`.
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.

---

### 11. Start Payment for a Hold
- **Method & Path:** `POST /bookings/{booking_id}/pay`
- **Auth:** User (`get_current_user`)
- **Path Parameters:**
  - `booking_id`: `integer` (required)
- **Request Body:** None
- **Success Response (`200 OK` — `PayOut`):**
  Idempotent while `status == "HELD"` and not expired (returns the same `payment_ref`).
  ```json
  {
    "booking_id": 12,
    "payment_ref": "pay_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `404 Not Found`: `{"detail": "There is no such booking, check id or user_id"}` (missing or owned by another user).
  - `409 Conflict`:
    - `{"detail": "Invalid booking"}` (`booking.status != "HELD"`)
    - `{"detail": "Booking has expired"}` (`booking.expires_at < now`)
  - `422 Unprocessable Entity`: Invalid `booking_id` (`detail` array).

---

### 12. Simulate Payment (Optional Dev/Demo Endpoint)
- **Method & Path:** `POST /bookings/{booking_id}/simulate-payment`
- **Auth:** User (`get_current_user`); disabled by default (`ENABLE_PAYMENT_SIMULATOR=false`).
- **Behavior:**
  - When `ENABLE_PAYMENT_SIMULATOR` is `false` (default), returns `404 Not Found` (`{"detail": "Not found"}`) before auth/booking checks.
  - When `ENABLE_PAYMENT_SIMULATOR=true`, verifies the booking exists, belongs to the authenticated user, and has `status == "HELD"` (ensuring a `payment_ref` exists), then delegates directly to `process_payment_webhook` (`status="succeeded"`).
- **Success Response (`200 OK`):** `{"status": "CONFIRMED" | "REFUND_REQUIRED"}` (if `expires_at` has passed before the expiry sweeper runs, `process_payment_webhook` marks it `REFUND_REQUIRED` and frees the seats).
- **Error Responses:**
  - `404 Not Found`: Simulator disabled (`"Not found"`), or booking missing / owned by another user (`"There is no such booking, check id or user_id"`).
  - `401 Unauthorized`: Missing or invalid token (when simulator is enabled).
  - `409 Conflict`: `{"detail": "Invalid booking"}` (`booking.status != "HELD"`).

---

### 13. Cancel a Hold
- **Method & Path:** `DELETE /bookings/{booking_id}`
- **Auth:** User (`get_current_user`)
- **Path Parameters:**
  - `booking_id`: `integer` (required)
- **Request Body:** None
- **Success Response (`200 OK` — `BookingOut`):**
  Booking object with `"status": "CANCELLED"`. Releases held seats back to `"AVAILABLE"`.
- **Error Responses:**
  - `401 Unauthorized`: `"Not authenticated"`, `"Invalid or expired token"`, or `"User not found"`.
  - `404 Not Found`: `{"detail": "Invalid booking id ....."}` (missing or owned by another user).
  - `409 Conflict`: `{"detail": "This seat is not held..."}` (`booking.status != "HELD"`).
  - `422 Unprocessable Entity`: Invalid `booking_id` (`detail` array).

---

### 14. Payment Webhook (Provider Only — Never Call From Frontend)
- **Method & Path:** `POST /webhooks/payment`
- **Auth:** HMAC-SHA256 `X-Signature` header over raw request body using `WEBHOOK_SECRET`.
- **Request Body (`application/json` — `WebHookIn`):**
  `{"provider_event_id": "<unique-str>", "payment_ref": "<str>", "status": "<str>"}` (`"succeeded"` confirms valid holds or sets expired/cancelled holds to `"REFUND_REQUIRED"`).
- **Success Response (`200 OK`):** `{"status": "CONFIRMED" | "REFUND_REQUIRED" | "Already Processed" | "ignored"}`
- **Error Responses:**
  - `401 Unauthorized`: `{"detail": "Invalid Signature"}`
  - `400 Bad Request`: `{"detail": "Invalid Payload"}`
  - `404 Not Found`: `{"detail": "booking not found...."}`
