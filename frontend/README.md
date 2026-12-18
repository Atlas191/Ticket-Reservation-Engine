# Ticket Engine — Frontend

A zero-dependency HTML5, CSS, and ES-module frontend for the Ticket Reservation Engine backend.

## 1. Start the Backend

From the repository root:

```bash
cp .env.example .env   # if not already created; replace "change-me" secrets
docker compose up -d --build
docker compose exec api python -m scripts.seed
```

`scripts.seed` creates a demo admin (`admin@example.com` / `admin12345`), a demo user (`demo@example.com` / `demo12345`), 4 events, and several pre-booked (`BOOKED`) seats with `CONFIRMED` bookings. It is safe to run multiple times.

## 2. Configure CORS

Make sure `.env` includes the origin where you serve the frontend:

```env
CORS_ORIGINS=http://localhost:5500,http://127.0.0.1:5500,http://[::]:5500,http://localhost:8080
```

If you change `.env`, restart the API container so FastAPI reloads settings:

```bash
docker compose up -d api
```

## 3. Serve the Frontend

Serve `frontend/` over any static HTTP server (ES modules require HTTP, not `file://`):

```bash
cd frontend
python3 -m http.server 5500
```

Open [http://localhost:5500](http://localhost:5500).

## 4. Changing the Backend URL (`env.js`)

`frontend/env.js` defines runtime configuration before `js/main.js` loads:

```js
window.APP_CONFIG = {
  API_BASE_URL: "http://localhost:8000",
  PAYMENT_SIMULATOR_PATH: "/bookings/{booking_id}/simulate-payment"
};
```

For staging or production deployment, overwrite `frontend/env.js` (or mount/generate it in your static host/container) with the deployed API origin and ensure that host's origin is included in the backend's `CORS_ORIGINS`.

## 5. Payment Confirmation & Optional Demo Simulator

`POST /bookings/{id}/pay` creates a `payment_ref`, while booking confirmation (`CONFIRMED`) happens only when the payment provider posts an HMAC-SHA256 signed payload to `POST /webhooks/payment`. Because the browser must never hold `WEBHOOK_SECRET`, the payment modal polls `GET /bookings/me` every 3 seconds and includes a `curl` guide (with a `<YOUR_WEBHOOK_SECRET>` placeholder) for local developer testing.

For local or live-demo testing, the backend also exposes `POST /bookings/{id}/simulate-payment` gated behind `ENABLE_PAYMENT_SIMULATOR=true` (off by default, returning `404` when disabled). When enabled in `.env` and `api` is restarted, clicking **Simulate successful payment (demo)** in the payment modal runs the same `process_payment_webhook` state machine on the backend.

## 6. Common Problems

- **CORS errors in the browser console:** Verify `CORS_ORIGINS` in `.env` matches the exact protocol, host, and port in your browser address bar (`http://localhost:5500` vs `http://127.0.0.1:5500`), then restart the `api` container.
- **Wrong `API_BASE_URL`:** Check `frontend/env.js` and ensure it points to the running FastAPI server without a trailing slash.
- **Backend not running / unreachable banner:** Confirm `docker compose ps` shows `api`, `db`, and `redis` running and `http://localhost:8000/health` returns `200`, then click **Retry** on the banner.
- **Expired token (`401`):** Access tokens expire after `JWT_EXPIRE_MINUTES` (default 60 minutes). The UI signs you out automatically and opens the sign-in modal.
- **Rate limit (`429`):** `POST /events/{id}/holds` allows `HOLD_RATE_LIMIT` (default 10) requests per 60 seconds per user. Wait for the `Retry-After` countdown before trying another hold.
