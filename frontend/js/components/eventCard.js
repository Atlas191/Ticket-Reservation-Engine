import { el } from "../utils/dom.js";
import { formatDateTime } from "../utils/format.js";
import { iconCalendar, iconMapPin } from "./icons.js";

export function createEventCard(event) {
  return el(
    "article",
    { className: "event-card" },
    el(
      "div",
      null,
      el("h2", { className: "event-card-title" }, event.name),
      el(
        "div",
        { className: "event-meta" },
        el("div", { className: "event-meta-row" }, iconMapPin(15), el("span", null, event.venue)),
        el("div", { className: "event-meta-row" }, iconCalendar(15), el("span", null, formatDateTime(event.starts_at)))
      )
    ),
    el(
      "div",
      { className: "spread" },
      el("span", { className: "mono muted", style: "font-size: var(--text-xs);" }, `Event #${event.id}`),
      el(
        "a",
        {
          href: `#/events/${event.id}`,
          className: "btn btn-primary btn-sm",
        },
        "View seats"
      )
    )
  );
}
