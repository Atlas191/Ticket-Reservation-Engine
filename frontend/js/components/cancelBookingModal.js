import { el } from "../utils/dom.js";
import { formatDateTime, formatMoney } from "../utils/format.js";
import { getRememberedBookingSeats } from "../state/cache.js";
import { cancelBooking } from "../api/bookings.js";
import { openModal } from "../ui/modal.js";
import { showToast } from "../ui/toast.js";

export function openCancelBookingModal({ booking, event, triggerEl, onCancelled }) {
  const rememberedSeats = getRememberedBookingSeats(booking.id);
  const errorBox = el("div", { className: "form-alert", role: "alert", hidden: true });

  const body = el(
    "div",
    { className: "stack-md" },
    errorBox,
    el(
      "p",
      null,
      "Are you sure you want to cancel this hold? The seats will be released immediately for other buyers."
    ),
    el(
      "div",
      { className: "kv-list" },
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Booking"),
        el("span", { className: "kv-val mono" }, `#${booking.id}`)
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Event"),
        el("span", { className: "kv-val" }, event ? event.name : `Event #${booking.event_id}`)
      ),
      rememberedSeats
        ? el(
            "div",
            { className: "kv-row" },
            el("span", { className: "kv-key" }, "Seats (local)"),
            el("span", { className: "kv-val mono" }, rememberedSeats.join(", "))
          )
        : null,
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Total"),
        el("span", { className: "kv-val" }, formatMoney(booking.total_amount))
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Hold expires"),
        el("span", { className: "kv-val" }, formatDateTime(booking.expires_at))
      )
    )
  );

  return openModal({
    title: "Cancel seat hold",
    body,
    triggerEl,
    actions: [
      {
        label: "Keep hold",
        className: "btn btn-secondary",
        onClick: (_, ctrl) => ctrl.close(false),
      },
      {
        label: "Yes, cancel hold",
        className: "btn btn-danger",
        onClick: async (e, ctrl) => {
          const btn = e.currentTarget;
          btn.textContent = "Cancelling…";
          ctrl.setBusy(true);
          errorBox.hidden = true;
          try {
            const updated = await cancelBooking(booking.id);
            ctrl.forceClose(updated);
            showToast(`Booking #${booking.id} cancelled and seats released.`, { variant: "success" });
            if (onCancelled) onCancelled(updated);
          } catch (err) {
            ctrl.setBusy(false);
            btn.textContent = "Yes, cancel hold";
            errorBox.textContent = err?.message || "Could not cancel booking.";
            errorBox.hidden = false;
            if (err?.status === 409 && onCancelled) {
              onCancelled(null);
            }
          }
        },
      },
    ],
  }).result;
}
