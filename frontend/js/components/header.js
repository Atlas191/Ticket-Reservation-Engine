import { clearEl, el } from "../utils/dom.js";
import { getState, isAdmin, isAuthenticated, subscribe } from "../state/store.js";
import { getCurrentHashPath } from "../router/router.js";
import { iconTicket } from "./icons.js";

export function mountHeaderAndFooter({ onOpenAuth, onLogout }) {
  const headerEl = document.getElementById("site-header");
  const footerHealthEl = document.getElementById("footer-health");

  const render = (state) => {
    const authed = isAuthenticated();
    const admin = isAdmin();
    const currentPath = getCurrentHashPath();

    if (headerEl) {
      clearEl(headerEl);

      const navItems = [
        { href: "#/events", path: "/events", label: "Events" },
        { href: "#/bookings", path: "/bookings", label: "My bookings" },
      ];
      if (admin) {
        navItems.push({ href: "#/admin", path: "/admin", label: "Admin" });
      }

      const nav = authed
        ? el(
            "nav",
            { className: "nav-links", "aria-label": "Primary navigation" },
            navItems.map((item) => {
              const isCurrent =
                currentPath === item.path ||
                (item.path === "/events" && currentPath.startsWith("/events/"));
              return el(
                "a",
                {
                  href: item.href,
                  className: "nav-link",
                  "aria-current": isCurrent ? "page" : null,
                },
                item.label
              );
            })
          )
        : null;

      const userEmail = state.auth.email;

      const authActions = authed
        ? el(
            "div",
            { className: "header-actions" },
            userEmail || admin
              ? el(
                  "span",
                  { className: "user-pill", title: userEmail || "Admin" },
                  userEmail ? el("span", { className: "user-pill-label" }, userEmail) : null,
                  admin ? el("span", { className: "badge badge--admin" }, "Admin") : null
                )
              : null,
            el(
              "button",
              {
                type: "button",
                className: "btn btn-secondary btn-sm",
                onClick: () => onLogout(),
              },
              "Sign out"
            )
          )
        : el(
            "div",
            { className: "header-actions" },
            el(
              "button",
              {
                type: "button",
                className: "btn btn-primary btn-sm btn-pill",
                onClick: (e) => onOpenAuth({ mode: "login", triggerEl: e.currentTarget, nextRoute: "/events" }),
              },
              "Log in"
            )
          );

      headerEl.appendChild(
        el(
          "div",
          { className: "container header-inner" },
          el(
            "a",
            { href: "#/", className: "brand-link" },
            el("span", { className: "brand-mark" }, iconTicket(18)),
            el("span", null, "Ticket Engine")
          ),
          nav,
          authActions
        )
      );
    }

    if (footerHealthEl) {
      clearEl(footerHealthEl);
      const { details, status } = state.health;
      if (status === "unreachable") {
        footerHealthEl.textContent = "Backend unreachable";
      } else if (status === "checking") {
        footerHealthEl.textContent = "Checking backend services…";
      } else {
        footerHealthEl.textContent = `Services: app ${details.app} · db ${details.db} · redis ${details.redis}`;
      }
    }
  };

  render(getState());
  subscribe(render);
  window.addEventListener("hashchange", () => render(getState()));
}
