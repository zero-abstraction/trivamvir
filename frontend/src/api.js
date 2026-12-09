const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

export const API_BASE =
  RAW_API_BASE || (import.meta.env.DEV ? "http://127.0.0.1:8000" : "");

const TOKEN_KEY = "trivamvir_token";
const THEME_KEY = "trivamvir_theme";

export function getSavedTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(theme) {
  const normalized = theme === "light" ? "light" : "dark";
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", normalized);
  }
  try {
    localStorage.setItem(THEME_KEY, normalized);
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getChatWebSocketUrl(gameId) {
  let wsBase;
  if (/^https?:\/\//i.test(API_BASE)) {
    wsBase = API_BASE.replace(/^http/i, "ws");
  } else {
    const proto = typeof window !== "undefined" && window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = typeof window !== "undefined" ? window.location.host : "127.0.0.1:8000";
    wsBase = `${proto}//${host}${API_BASE}`;
  }
  const token = getToken();
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${wsBase}/ws/chat/${gameId}/${query}`;
}

export function saveSession(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
}

export function formatError(data) {
  if (!data) return "Something went wrong. Is the backend running?";
  if (typeof data === "string") return data;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.non_field_errors)) return data.non_field_errors.join(" ");

  const parts = Object.entries(data).map(([field, value]) => {
    const message = Array.isArray(value) ? value.join(" ") : String(value);
    return field === "non_field_errors" ? message : `${field}: ${message}`;
  });

  return parts.join(" ") || "Request failed.";
}

export function profileNeedsOnboarding(profile) {
  return !profile?.full_name?.trim() || !profile?.city?.trim();
}

export async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };

  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Token ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach the server. Please check your connection and try again.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(formatError(data));
    error.status = response.status;
    throw error;
  }

  return data;
}
