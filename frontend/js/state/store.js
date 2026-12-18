import { CONFIG } from "../config.js";
import { decodeJwtPayload, isTokenExpired } from "../utils/jwt.js";

function getStorage() {
  return CONFIG.TOKEN_STORAGE === "local" ? window.localStorage : window.sessionStorage;
}

const initialState = {
  auth: {
    token: null,
    userId: null,
    role: null,
    email: null,
    exp: null,
  },
  health: {
    status: "checking", // "checking" | "ok" | "degraded" | "unreachable"
    details: { app: "ok", db: "ok", redis: "ok" },
    lastCheckedAt: null,
  },
  banner: {
    visible: false,
    variant: "error", // "error" | "warning"
    message: "",
    retryFn: null,
  },
  selection: {
    eventId: null,
    seatsById: {}, // { [id]: { id, label, price } }
  },
  rateLimitUntil: 0,
  lastBookedEventId: null,
};

let state = structuredClone(initialState);
const listeners = new Set();
let expiryTimerId = null;
let onExpiredCallback = null;

function notify() {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch (err) {
      console.error("Store listener error:", err);
    }
  }
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setState(updater) {
  const patch = typeof updater === "function" ? updater(state) : updater;
  if (!patch || typeof patch !== "object") return;
  state = { ...state, ...patch };
  notify();
}

export function setExpiryHandler(fn) {
  onExpiredCallback = fn;
}

function clearExpiryTimer() {
  if (expiryTimerId !== null) {
    clearTimeout(expiryTimerId);
    expiryTimerId = null;
  }
}

function scheduleExpiryTimer(expSeconds) {
  clearExpiryTimer();
  if (!expSeconds) return;
  const msUntilExpiry = expSeconds * 1000 - Date.now();
  if (msUntilExpiry <= 0) {
    clearAuth();
    if (onExpiredCallback) onExpiredCallback();
    return;
  }
  // Cap setTimeout to ~24 days max to avoid 32-bit overflow
  const delay = Math.min(msUntilExpiry, 2_000_000_000);
  expiryTimerId = setTimeout(() => {
    const currentExp = state.auth.exp;
    if (currentExp && Date.now() >= currentExp * 1000) {
      clearAuth();
      if (onExpiredCallback) onExpiredCallback();
    } else if (currentExp) {
      scheduleExpiryTimer(currentExp);
    }
  }, delay);
}

export function setAuthToken(token, email = null) {
  const payload = decodeJwtPayload(token);
  if (!payload || isTokenExpired(payload)) {
    clearAuth();
    return false;
  }
  const resolvedEmail = email || state.auth.email;
  try {
    getStorage().setItem(CONFIG.TOKEN_KEY, token);
    if (resolvedEmail) {
      getStorage().setItem(CONFIG.EMAIL_KEY, resolvedEmail);
    }
  } catch {
    // Storage unavailable; keep in memory
  }
  state = {
    ...state,
    auth: {
      token,
      userId: payload.sub,
      role: payload.role,
      email: resolvedEmail,
      exp: payload.exp,
    },
  };
  scheduleExpiryTimer(payload.exp);
  notify();
  return true;
}

export function setAuthUserEmail(email) {
  if (!state.auth.token) return;
  try {
    if (email) {
      getStorage().setItem(CONFIG.EMAIL_KEY, email);
    }
  } catch {
    // Ignore storage errors
  }
  state = {
    ...state,
    auth: {
      ...state.auth,
      email,
    },
  };
  notify();
}

export function restoreAuthFromStorage() {
  let token = null;
  let email = null;
  try {
    token = getStorage().getItem(CONFIG.TOKEN_KEY);
    email = getStorage().getItem(CONFIG.EMAIL_KEY);
  } catch {
    token = null;
    email = null;
  }
  if (!token) return false;
  const payload = decodeJwtPayload(token);
  if (!payload || isTokenExpired(payload)) {
    clearAuth();
    return false;
  }
  state = {
    ...state,
    auth: {
      token,
      userId: payload.sub,
      role: payload.role,
      email: email || null,
      exp: payload.exp,
    },
  };
  scheduleExpiryTimer(payload.exp);
  notify();
  return true;
}

export function clearAuth() {
  clearExpiryTimer();
  try {
    getStorage().removeItem(CONFIG.TOKEN_KEY);
    getStorage().removeItem(CONFIG.EMAIL_KEY);
  } catch {
    // Ignore storage errors
  }
  state = {
    ...state,
    auth: {
      token: null,
      userId: null,
      role: null,
      email: null,
      exp: null,
    },
    selection: {
      eventId: null,
      seatsById: {},
    },
  };
  notify();
}

export function isAuthenticated() {
  const { token, exp } = state.auth;
  if (!token || !exp) return false;
  if (Date.now() >= exp * 1000) {
    clearAuth();
    return false;
  }
  return true;
}

export function isAdmin() {
  return isAuthenticated() && state.auth.role === "admin";
}

export function setHealth(healthPatch) {
  state = {
    ...state,
    health: {
      ...state.health,
      ...healthPatch,
      lastCheckedAt: Date.now(),
    },
  };
  notify();
}

export function showBanner({ message, variant = "error", retryFn = null }) {
  state = {
    ...state,
    banner: {
      visible: true,
      variant,
      message,
      retryFn,
    },
  };
  notify();
}

export function hideBanner() {
  if (!state.banner.visible) return;
  state = {
    ...state,
    banner: {
      visible: false,
      variant: "error",
      message: "",
      retryFn: null,
    },
  };
  notify();
}

export function setSelectionForEvent(eventId, seatsById) {
  state = {
    ...state,
    selection: {
      eventId,
      seatsById: { ...seatsById },
    },
  };
  notify();
}

export function clearSelection() {
  state = {
    ...state,
    selection: {
      eventId: state.selection.eventId,
      seatsById: {},
    },
  };
  notify();
}

export function setRateLimitSeconds(seconds) {
  const until = Date.now() + Math.max(1, seconds) * 1000;
  state = {
    ...state,
    rateLimitUntil: until,
  };
  notify();
}
