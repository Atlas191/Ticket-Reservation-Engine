import { CONFIG } from "../config.js";

const eventPageCache = new Map(); // key `${skip}:${limit}` -> { data, expiresAt }
const eventsById = new Map(); // id -> EventOut

export function getCachedEventsPage(skip, limit) {
  const key = `${skip}:${limit}`;
  const entry = eventPageCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    eventPageCache.delete(key);
    return null;
  }
  return entry.data;
}

export function setCachedEventsPage(skip, limit, data) {
  const key = `${skip}:${limit}`;
  eventPageCache.set(key, {
    data,
    expiresAt: Date.now() + CONFIG.EVENTS_CACHE_TTL_MS,
  });
  if (Array.isArray(data?.items)) {
    for (const ev of data.items) {
      eventsById.set(Number(ev.id), ev);
    }
  }
}

export function cacheEvent(ev) {
  if (ev && ev.id !== undefined) {
    eventsById.set(Number(ev.id), ev);
  }
}

export function getCachedEventById(id) {
  return eventsById.get(Number(id)) || null;
}

export function invalidateEventsCache() {
  eventPageCache.clear();
}

export function clearAllCaches() {
  eventPageCache.clear();
  eventsById.clear();
}

export function rememberBookingSeats(bookingId, seatLabels) {
  if (!bookingId || !Array.isArray(seatLabels) || seatLabels.length === 0) return;
  try {
    const raw = window.sessionStorage.getItem(CONFIG.REMEMBERED_SEATS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[String(bookingId)] = seatLabels;
    window.sessionStorage.setItem(CONFIG.REMEMBERED_SEATS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/availability issues
  }
}

export function getRememberedBookingSeats(bookingId) {
  if (!bookingId) return null;
  try {
    const raw = window.sessionStorage.getItem(CONFIG.REMEMBERED_SEATS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const list = map?.[String(bookingId)];
    return Array.isArray(list) && list.length > 0 ? list : null;
  } catch {
    return null;
  }
}
