import { el } from "../utils/dom.js";
import { formatMoney, parseDecimal } from "../utils/format.js";
import { openModal } from "../ui/modal.js";

export function openHoldReviewModal({ event, seats, triggerEl, onConfirm }) {
  const total = seats.reduce((sum, s) => sum + parseDecimal(s.price), 0);
  const errorBox = el("div", { className: "form-alert", role: "alert", hidden: true });

  const body = el(
    "div",
    { className: "stack-md" },
    errorBox,
    el(
      "div",
      { className: "kv-list" },
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Event"),
        el("span", { className: "kv-val" }, event ? event.name : "Selected event")
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, `Seats (${seats.length})`),
        el("span", { className: "kv-val mono" }, seats.map((s) => s.label).join(", "))
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Total amount"),
        el("span", { className: "kv-val" }, formatMoney(total))
      )
    ),
    el(
      "div",
      { className: "form-alert form-alert--info" },
      "Seats are held only for a limited time set by the server. Complete payment before the hold expires, or the seats return to sale."
    )
  );

  const modal = openModal({
    title: "Review seat hold",
    body,
    triggerEl,
    actions: [
      {
        label: "Back",
        className: "btn btn-secondary",
        onClick: (_, ctrl) => ctrl.close(false),
      },
      {
        label: "Confirm hold",
        className: "btn btn-primary",
        onClick: async (e, ctrl) => {
          const btn = e.currentTarget;
          const prevLabel = btn.textContent;
          btn.textContent = "Holding seats…";
          ctrl.setBusy(true);
          errorBox.hidden = true;
          try {
            const booking = await onConfirm();
            ctrl.forceClose(booking);
          } catch (err) {
            ctrl.setBusy(false);
            btn.textContent = prevLabel;
            if (err?.status === 409 || err?.status === 429 || err?.status === 401) {
              ctrl.forceClose({ error: err });
              return;
            }
            errorBox.textContent = err?.message || "Could not hold seats.";
            errorBox.hidden = false;
          }
        },
      },
    ],
  });

  return modal.result;
}
