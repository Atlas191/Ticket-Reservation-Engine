import { request } from "./client.js";
import { cacheEvent, getCachedEventById, getCachedEventsPage, invalidateEventsCache, setCachedEventsPage } from "../state/cache.js";

export async function listEvents({ skip = 0, limit = 10, force = false, signal } = {}) {
  if (!force) {
    const cached = getCachedEventsPage(skip, limit);
    if (cached) return cached;
  }
  const params = new URLSearchParams({
    skip: String(skip),
    limit: String(limit),
  });
  const data = await request(`/events?${params.toString()}`, {
    method: "GET",
    signal,
  });
  setCachedEventsPage(skip, limit, data);
  return data;
}

export async function findEventById(eventId, { signal } = {}) {
  const numericId = Number(eventId);
  const cached = getCachedEventById(numericId);
  if (cached) return cached;

  let skip = 0;
  const limit = 100;
  while (true) {
    const page = await listEvents({ skip, limit, signal });
    const items = page?.items || [];
    const found = items.find((item) => Number(item.id) === numericId);
    if (found) return found;
    skip += items.length;
    if (items.length === 0 || skip >= Number(page?.total || 0)) {
      return null;
    }
  }
}

export function getSeatMap(eventId, { signal } = {}) {
  return request(`/events/${encodeURIComponent(eventId)}/seats`, {
    method: "GET",
    signal,
  });
}

export function holdSeats(eventId, seatIds) {
  return request(`/events/${encodeURIComponent(eventId)}/holds`, {
    method: "POST",
    body: { seat_ids: seatIds },
  });
}

export async function createEvent(payload) {
  const created = await request("/events", {
    method: "POST",
    body: payload,
  });
  invalidateEventsCache();
  cacheEvent(created);
  return created;
}
