import { request } from "./client.js";
import { CONFIG } from "../config.js";

export function listMyBookings({ signal, trackRouteCancel = true } = {}) {
  return request("/bookings/me", {
    method: "GET",
    signal,
    trackRouteCancel,
  });
}

export function startPayment(bookingId) {
  return request(`/bookings/${encodeURIComponent(bookingId)}/pay`, {
    method: "POST",
  });
}

export function cancelBooking(bookingId) {
  return request(`/bookings/${encodeURIComponent(bookingId)}`, {
    method: "DELETE",
  });
}

export function simulatePaymentIfConfigured(bookingId) {
  if (!CONFIG.PAYMENT_SIMULATOR_PATH) {
    throw new Error("Payment simulator is not configured.");
  }
  const path = CONFIG.PAYMENT_SIMULATOR_PATH.replace("{booking_id}", encodeURIComponent(bookingId));
  return request(path, { method: "POST" });
}
