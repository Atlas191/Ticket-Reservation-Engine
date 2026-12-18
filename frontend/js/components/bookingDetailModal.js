import { el } from "../utils/dom.js";
import { formatDateTime, formatMoney } from "../utils/format.js";
import { getRememberedBookingSeats } from "../state/cache.js";
import { openModal } from "../ui/modal.js";
import { createStatusBadge, getBookingStatusMeta, isBookingLocallyExpired } from "./statusBadge.js";

export function openBookingDetailModal({ booking, event, triggerEl, onPay, onCancel }) {
  const rememberedSeats = getRememberedBookingSeats(booking.id);
  const meta = getBookingStatusMeta(booking);
  const locallyExpired = isBookingLocallyExpired(booking);

  const body = el(
    "div",
    { className: "stack-md" },
    el(
      "div",
      { className: "cluster" },
      createStatusBadge(booking),
      el("span", { className: "muted", style: "font-size: var(--text-sm);" }, meta.explanation)
    ),
    el(
      "div",
      { className: "kv-list" },
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Booking ID"),
        el("span", { className: "kv-val mono" }, `#${booking.id}`)
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Event"),
        el(
          "span",
          { className: "kv-val" },
          event ? `${event.name} (${event.venue})` : `Event #${booking.event_id}`
        )
      ),
      event
        ? el(
            "div",
            { className: "kv-row" },
            el("span", { className: "kv-key" }, "Event starts"),
            el("span", { className: "kv-val" }, formatDateTime(event.starts_at))
          )
        : null,
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Seats"),
        el(
          "span",
          { className: "kv-val" },
          rememberedSeats
            ? `${rememberedSeats.join(", ")} (remembered locally)`
            : "Not returned by booking API"
        )
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Total amount"),
        el("span", { className: "kv-val" }, formatMoney(booking.total_amount))
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Hold expires at"),
        el("span", { className: "kv-val" }, formatDateTime(booking.expires_at))
      )
    )
  );

  const actions = [
    {
      label: "Open event seat map",
      className: "btn btn-secondary",
      onClick: (_, ctrl) => {
        ctrl.close();
        window.location.hash = `#/events/${booking.event_id}`;
      },
    },
  ];

  if (booking.status === "HELD" && onCancel) {
    actions.push({
      label: "Cancel hold",
      className: "btn btn-danger-outline",
      onClick: (_, ctrl) => {
        ctrl.close();
        onCancel(booking, triggerEl);
      },
    });
  }

  if (booking.status === "HELD" && !locallyExpired && onPay) {
    actions.push({
      label: "Pay",
      className: "btn btn-primary",
      onClick: (_, ctrl) => {
        ctrl.close();
        onPay(booking, triggerEl);
      },
    });
  } else {
    actions.push({
      label: "Close",
      className: "btn btn-primary",
      onClick: (_, ctrl) => ctrl.close(),
    });
  }

  return openModal({
    title: `Booking #${booking.id}`,
    body,
    triggerEl,
    actions,
  });
}
