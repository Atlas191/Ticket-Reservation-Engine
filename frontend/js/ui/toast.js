import { el } from "../utils/dom.js";
import { iconAlert, iconCheck, iconClose } from "../components/icons.js";

const toastTimers = new WeakMap();

export function showToast(message, { variant = "info", durationMs = 4000 } = {}) {
  const region = document.getElementById("toast-region");
  if (!region) return;

  // Keep at most 4 visible toasts
  while (region.children.length >= 4) {
    dismissToast(region.firstElementChild);
  }

  const icon = variant === "success" ? iconCheck(16) : iconAlert(16);
  const roleAttr = variant === "error" ? "alert" : "status";
  const progressBar = durationMs > 0 ? el("div", { className: "toast-progress", "aria-hidden": "true" }) : null;

  const toastEl = el(
    "div",
    { className: `toast toast--${variant}`, role: roleAttr },
    el(
      "div",
      { className: "toast-body" },
      el("span", { className: "toast-icon" }, icon),
      el("span", null, message)
    ),
    el(
      "button",
      {
        type: "button",
        className: "btn btn-ghost btn-icon",
        "aria-label": "Dismiss notification",
        onClick: () => dismissToast(toastEl),
      },
      iconClose(14)
    ),
    progressBar
  );

  if (durationMs > 0) {
    toastEl.style.setProperty("--toast-duration", `${durationMs}ms`);
    let remainingMs = durationMs;
    let startedAt = 0;

    const startTimer = () => {
      if (remainingMs <= 0) {
        dismissToast(toastEl);
        return;
      }
      startedAt = Date.now();
      const id = setTimeout(() => dismissToast(toastEl), remainingMs);
      toastTimers.set(toastEl, id);
    };

    const pauseTimer = () => {
      const id = toastTimers.get(toastEl);
      if (id) {
        clearTimeout(id);
        toastTimers.delete(toastEl);
        remainingMs = Math.max(0, remainingMs - (Date.now() - startedAt));
      }
    };

    toastEl.addEventListener("mouseenter", pauseTimer);
    toastEl.addEventListener("mouseleave", startTimer);
    toastEl.addEventListener("focusin", pauseTimer);
    toastEl.addEventListener("focusout", startTimer);
    if (progressBar) {
      progressBar.addEventListener("animationend", () => dismissToast(toastEl), { once: true });
    }

    region.appendChild(toastEl);
    startTimer();
  } else {
    region.appendChild(toastEl);
  }
}

export function dismissToast(toastEl) {
  const id = toastTimers.get(toastEl);
  if (id) clearTimeout(id);
  toastEl.remove();
}
