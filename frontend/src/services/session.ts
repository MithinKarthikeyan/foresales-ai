/**
 * The signed-in session, shared by every module that talks to the backend.
 * No imports here, so api.ts, auth.ts and workspace.ts can all use it without import cycles.
 * The token lives in sessionStorage: it is gone when the tab closes.
 */
const KEY = "foresales.token";
const REASON_KEY = "foresales.signoutReason";
const EVT = "foresales:auth";

export const getToken = (): string | null => (typeof window === "undefined" ? null : sessionStorage.getItem(KEY));

export function setToken(t: string | null) {
  if (typeof window === "undefined") return;
  if (t) { sessionStorage.setItem(KEY, t); sessionStorage.removeItem(REASON_KEY); } else sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVT));
}

export const onAuthChange = (cb: () => void) => { window.addEventListener(EVT, cb); return () => window.removeEventListener(EVT, cb); };

/** Headers to add to any backend call. Empty when signed out. */
export function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

/** Sign out and remember why, so the login screen can say it. */
export function signOut(reason?: string) {
  if (typeof window === "undefined") return;
  if (reason) sessionStorage.setItem(REASON_KEY, reason);
  setToken(null);
}

/** The message from the last forced sign-out (read once). */
export function takeSignOutReason(): string | null {
  if (typeof window === "undefined") return null;
  const r = sessionStorage.getItem(REASON_KEY);
  sessionStorage.removeItem(REASON_KEY);
  return r;
}

/** Call after any backend response: a 401 while signed in ends the session with the backend's message. */
export function handleUnauthorized(status: number, detail?: unknown) {
  if (status !== 401 || !getToken()) return;
  signOut(typeof detail === "string" && detail ? detail : "Your session has ended. Please sign in again.");
}
