import { request } from "./client.js";

export function registerUser({ email, password }) {
  return request("/auth/register", {
    method: "POST",
    body: { email, password },
    skipAuth: true,
  });
}

export function loginUser({ email, password }) {
  const form = new URLSearchParams();
  form.set("username", email);
  form.set("password", password);
  return request("/auth/login", {
    method: "POST",
    form,
    skipAuth: true,
    isLogin: true,
  });
}

export function fetchCurrentUser({ signal } = {}) {
  return request("/me", {
    method: "GET",
    trackRouteCancel: false,
    signal,
  });
}
