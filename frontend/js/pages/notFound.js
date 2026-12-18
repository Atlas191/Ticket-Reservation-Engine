import { clearEl, el } from "../utils/dom.js";
import { isAuthenticated } from "../state/store.js";

export function renderNotFoundPage(container, { path }) {
  clearEl(container);
  container.appendChild(
    el(
      "div",
      { className: "container" },
      el(
        "div",
        { className: "state-panel" },
        el("h1", null, "Page not found"),
        el("p", null, `No route matches "${path}".`),
        el(
          "div",
          { className: "cluster" },
          el("a", { href: "#/", className: "btn btn-primary" }, "Home"),
          isAuthenticated()
            ? el("a", { href: "#/events", className: "btn btn-secondary" }, "Browse events")
            : null
        )
      )
    )
  );
  return () => {};
}
