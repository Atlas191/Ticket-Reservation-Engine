import { clearEl, el } from "../utils/dom.js";
import { openModal } from "../ui/modal.js";
import { showToast } from "../ui/toast.js";
import { fetchCurrentUser, loginUser, registerUser } from "../api/auth.js";
import { setAuthToken, setAuthUserEmail } from "../state/store.js";
import { validateLogin, validateRegister } from "../utils/validate.js";

export function openAuthModal({
  initialMode = "login",
  notice = "",
  triggerEl = null,
  onSuccess = null,
} = {}) {
  let mode = initialMode === "register" ? "register" : "login";
  let showPassword = false;
  let fieldErrors = {};
  let formError = "";
  let savedEmail = "";

  const wrapper = el("div", { className: "stack-md" });
  const noticeBox = notice
    ? el("div", { className: "form-alert form-alert--warning", role: "status" }, notice)
    : null;

  const loginTabBtn = el("button", {
    type: "button",
    role: "tab",
    className: "tab-btn",
    id: "auth-tab-login",
    "aria-selected": String(mode === "login"),
    onClick: () => switchMode("login"),
  }, "Sign in");

  const registerTabBtn = el("button", {
    type: "button",
    role: "tab",
    className: "tab-btn",
    id: "auth-tab-register",
    "aria-selected": String(mode === "register"),
    onClick: () => switchMode("register"),
  }, "Create account");

  const tabBar = el("div", { className: "tabs", role: "tablist" }, loginTabBtn, registerTabBtn);
  const formContainer = el("div");

  if (noticeBox) wrapper.appendChild(noticeBox);
  wrapper.appendChild(tabBar);
  wrapper.appendChild(formContainer);

  const modal = openModal({
    title: mode === "login" ? "Sign in" : "Create account",
    body: wrapper,
    triggerEl,
  });

  function switchMode(nextMode) {
    if (modal.busy || mode === nextMode) return;
    const emailInput = formContainer.querySelector("#auth-email");
    if (emailInput) savedEmail = emailInput.value;
    mode = nextMode;
    fieldErrors = {};
    formError = "";
    showPassword = false;
    loginTabBtn.setAttribute("aria-selected", String(mode === "login"));
    registerTabBtn.setAttribute("aria-selected", String(mode === "register"));
    modal.setTitle(mode === "login" ? "Sign in" : "Create account");
    renderForm();
    const nextEmail = formContainer.querySelector("#auth-email");
    if (nextEmail) nextEmail.focus();
  }

  function renderForm() {
    clearEl(formContainer);

    const emailInput = el("input", {
      id: "auth-email",
      name: "email",
      type: "email",
      className: "input",
      autocomplete: "email",
      placeholder: "you@example.com",
      value: savedEmail,
      required: true,
      "aria-invalid": fieldErrors.email ? "true" : null,
      "aria-describedby": fieldErrors.email ? "auth-email-err" : null,
      autofocus: true,
    });

    const passwordInput = el("input", {
      id: "auth-password",
      name: "password",
      type: showPassword ? "text" : "password",
      className: "input input--with-toggle",
      autocomplete: mode === "login" ? "current-password" : "new-password",
      placeholder: mode === "register" ? "8 to 72 characters" : "Enter password",
      required: true,
      minlength: mode === "register" ? "8" : null,
      maxlength: mode === "register" ? "72" : null,
      "aria-invalid": fieldErrors.password ? "true" : null,
      "aria-describedby": fieldErrors.password ? "auth-password-err" : null,
    });

    const toggleBtn = el(
      "button",
      {
        type: "button",
        className: "password-toggle",
        "aria-label": showPassword ? "Hide password" : "Show password",
        onClick: () => {
          showPassword = !showPassword;
          passwordInput.type = showPassword ? "text" : "password";
          toggleBtn.textContent = showPassword ? "Hide" : "Show";
          toggleBtn.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
        },
      },
      showPassword ? "Hide" : "Show"
    );

    const submitBtn = el(
      "button",
      { type: "submit", className: "btn btn-primary" },
      mode === "login" ? "Sign in" : "Create account & sign in"
    );

    const form = el(
      "form",
      {
        className: "form-grid",
        novalidate: true,
        onSubmit: async (e) => {
          e.preventDefault();
          savedEmail = emailInput.value.trim();
          const password = passwordInput.value;
          const errors =
            mode === "login"
              ? validateLogin({ email: savedEmail, password })
              : validateRegister({ email: savedEmail, password });

          if (Object.keys(errors).length > 0) {
            fieldErrors = errors;
            formError = "";
            renderForm();
            return;
          }

          fieldErrors = {};
          formError = "";
          modal.setBusy(true);
          submitBtn.textContent = mode === "login" ? "Signing in…" : "Creating account…";

          try {
            if (mode === "register") {
              await registerUser({ email: savedEmail, password });
            }
            const tokenRes = await loginUser({ email: savedEmail, password });
            const stored = setAuthToken(tokenRes.access_token, savedEmail);
            if (!stored) {
              throw new Error("Received an invalid or expired token.");
            }
            // Confirm user profile via /me if available
            try {
              const me = await fetchCurrentUser();
              if (me?.email) setAuthUserEmail(me.email);
            } catch {
              // Non-fatal: email from login form is already set
            }
            modal.forceClose({ authenticated: true });
            showToast(
              mode === "register" ? "Account created and signed in." : "Signed in.",
              { variant: "success" }
            );
            if (onSuccess) onSuccess();
          } catch (err) {
            if (err?.isAborted) return;
            if (err?.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
              fieldErrors = err.fieldErrors;
            }
            formError = err?.message || "Authentication failed.";
            modal.setBusy(false);
            renderForm();
          }
        },
      },
      formError ? el("div", { className: "form-alert", role: "alert" }, formError) : null,
      el(
        "div",
        { className: "field" },
        el("label", { className: "field-label", for: "auth-email" }, "Email"),
        emailInput,
        fieldErrors.email
          ? el("span", { id: "auth-email-err", className: "field-error" }, fieldErrors.email)
          : null
      ),
      el(
        "div",
        { className: "field" },
        el("label", { className: "field-label", for: "auth-password" }, "Password"),
        el("div", { className: "input-wrap" }, passwordInput, toggleBtn),
        mode === "register"
          ? el("span", { className: "field-hint" }, "Use 8 to 72 characters.")
          : null,
        fieldErrors.password
          ? el("span", { id: "auth-password-err", className: "field-error" }, fieldErrors.password)
          : null
      ),
      el("div", { className: "cluster", style: "justify-content: flex-end; margin-top: 0.25rem;" }, submitBtn)
    );

    formContainer.appendChild(form);
  }

  renderForm();
  return modal;
}
