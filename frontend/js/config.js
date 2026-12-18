const runtimeConfig = typeof window !== "undefined" && window.APP_CONFIG ? window.APP_CONFIG : {};

export const CONFIG = Object.freeze({
  API_BASE_URL: String(runtimeConfig.API_BASE_URL || "http://localhost:8000").replace(/\/+$/, ""),
  PAYMENT_SIMULATOR_PATH: String(runtimeConfig.PAYMENT_SIMULATOR_PATH || "").trim(),
  CURRENCY: "INR",
  LOCALE: "en-IN",
  TOKEN_STORAGE: "session", // "session" (default) or "local"
  TOKEN_KEY: "ticket_engine_auth_token",
  EMAIL_KEY: "ticket_engine_auth_email",
  REMEMBERED_SEATS_KEY: "ticket_engine_booking_seats",
  REQUEST_TIMEOUT_MS: 15000,
  HEALTH_POLL_MS: 30000,
  SEAT_MAP_POLL_MS: 12000,
  PAYMENT_POLL_MS: 3000,
  EVENTS_CACHE_TTL_MS: 30000,
  MAX_HOLD_SEATS: 6,
  EVENTS_PAGE_SIZES: [10, 20, 50],
});
