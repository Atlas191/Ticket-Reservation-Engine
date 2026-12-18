import { clearEl, el } from "../utils/dom.js";
import { iconAlert, iconRefresh } from "../components/icons.js";
import { getState, subscribe } from "../state/store.js";

let mounted = false;

export function mountGlobalBanner(onDefaultRetry) {
  if (mounted) return;
  mounted = true;

  const container = document.getElementById("global-banner");
  if (!container) return;

  const render = (state) => {
    clearEl(container);
    const { visible, variant, message, retryFn } = state.banner;
    if (!visible) return;

    const retryHandler = retryFn || onDefaultRetry;
    const bannerClass = variant === "warning" ? "banner banner--warning" : "banner";

    container.appendChild(
      el(
        "div",
        { className: bannerClass, role: "alert" },
        el(
          "div",
          { className: "container banner-inner" },
          el(
            "div",
            { className: "banner-content" },
            iconAlert(18),
            el("span", null, message)
          ),
          retryHandler
            ? el(
                "button",
                {
                  type: "button",
                  className: "btn btn-secondary btn-sm",
                  onClick: () => retryHandler(),
                },
                iconRefresh(14),
                "Retry"
              )
            : null
        )
      )
    );
  };

  render(getState());
  subscribe(render);
}
