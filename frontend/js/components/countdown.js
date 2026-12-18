import { el } from "../utils/dom.js";
import { formatCountdown } from "../utils/format.js";
import { iconClock } from "./icons.js";

export function createCountdown({ expiresAt, onExpire = null, labelPrefix = "Expires in" }) {
  const targetMs = new Date(expiresAt).getTime();
  const valueEl = el("span", null, "00:00");
  const root = el(
    "span",
    { className: "countdown-pill", "aria-live": "off" },
    iconClock(14),
    labelPrefix ? el("span", null, `${labelPrefix} `) : null,
    valueEl
  );

  let timerId = null;
  let firedExpire = false;

  const update = () => {
    const remaining = Number.isFinite(targetMs) ? targetMs - Date.now() : 0;
    valueEl.textContent = formatCountdown(remaining);
    if (remaining <= 60_000 && remaining > 0) {
      root.classList.add("countdown-pill--urgent");
    } else {
      root.classList.remove("countdown-pill--urgent");
    }
    if (remaining <= 0) {
      stop();
      if (!firedExpire && onExpire) {
        firedExpire = true;
        onExpire();
      }
    }
  };

  const stop = () => {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  update();
  if (Number.isFinite(targetMs) && targetMs > Date.now()) {
    timerId = setInterval(update, 1000);
  }

  return {
    el: root,
    stop,
    isExpired: () => !Number.isFinite(targetMs) || targetMs <= Date.now(),
  };
}
