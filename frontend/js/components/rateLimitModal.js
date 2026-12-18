import { el } from "../utils/dom.js";
import { openModal } from "../ui/modal.js";

export function openRateLimitModal({ seconds, message, triggerEl = null }) {
  let remaining = Math.max(1, Number(seconds) || 60);
  const countEl = el("span", { className: "mono", style: "font-weight: 700;" }, `${remaining}s`);

  const body = el(
    "div",
    { className: "stack-md" },
    el(
      "div",
      { className: "form-alert form-alert--warning", role: "alert" },
      message || "Too many hold requests in a short time."
    ),
    el(
      "p",
      null,
      "Please wait ",
      countEl,
      " before attempting another seat hold. The Hold button is temporarily disabled."
    )
  );

  let timerId = null;
  const modal = openModal({
    title: "Rate limit reached",
    body,
    triggerEl,
    onClose: () => {
      if (timerId !== null) clearInterval(timerId);
    },
    actions: [
      {
        label: "OK",
        className: "btn btn-primary",
        onClick: (_, ctrl) => ctrl.close(true),
      },
    ],
  });

  timerId = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(timerId);
      timerId = null;
      countEl.textContent = "0s";
      modal.close(true);
    } else {
      countEl.textContent = `${remaining}s`;
    }
  }, 1000);

  return modal;
}
