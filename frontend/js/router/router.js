const routes = [];
let notFoundHandler = null;
let beforeNavigateHandler = null;
let currentCleanup = null;
let currentRoute = null;

export function registerRoute(pattern, handler) {
  routes.push({ pattern, handler });
}

export function setNotFoundHandler(handler) {
  notFoundHandler = handler;
}

export function setBeforeNavigate(handler) {
  beforeNavigateHandler = handler;
}

export function getCurrentHashPath() {
  const raw = window.location.hash || "#/";
  const withoutHash = raw.startsWith("#") ? raw.slice(1) : raw;
  const [pathPart] = withoutHash.split("?");
  if (!pathPart || pathPart === "") return "/";
  return pathPart.startsWith("/") ? pathPart : `/${pathPart}`;
}

export function navigate(path) {
  const target = path.startsWith("#") ? path : `#${path.startsWith("/") ? path : `/${path}`}`;
  if (window.location.hash === target) {
    renderCurrentRoute();
  } else {
    window.location.hash = target;
  }
}

export function getActiveRoute() {
  return currentRoute;
}

function matchRoute(path) {
  for (const route of routes) {
    if (typeof route.pattern === "string") {
      if (route.pattern === path) {
        return { handler: route.handler, params: {} };
      }
    } else if (route.pattern instanceof RegExp) {
      const match = route.pattern.exec(path);
      if (match) {
        return { handler: route.handler, params: match.groups || {} };
      }
    }
  }
  return null;
}

export function renderCurrentRoute() {
  if (typeof currentCleanup === "function") {
    try {
      currentCleanup();
    } catch (err) {
      console.error("Route cleanup error:", err);
    }
    currentCleanup = null;
  }

  if (beforeNavigateHandler) {
    beforeNavigateHandler();
  }

  const path = getCurrentHashPath();
  currentRoute = path;
  const matched = matchRoute(path);

  if (matched) {
    currentCleanup = matched.handler(matched.params) || null;
  } else if (notFoundHandler) {
    currentCleanup = notFoundHandler({ path }) || null;
  }
}

export function startRouter() {
  window.addEventListener("hashchange", renderCurrentRoute);
  renderCurrentRoute();
}
