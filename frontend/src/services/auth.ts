/** Login token handling. The token lives in sessionStorage: it is gone when the tab closes. */
import { getApiBaseUrl } from "./api";

const KEY = "foresales.token";
const EVT = "foresales:auth";

export const getToken = () => (typeof window === "undefined" ? null : sessionStorage.getItem(KEY));
export function setToken(t: string | null) {
  if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVT));
}
export const onAuthChange = (cb: () => void) => { window.addEventListener(EVT, cb); return () => window.removeEventListener(EVT, cb); };

export type AuthConfig = { required: boolean; registration_open: boolean };

async function post(path: string, body: unknown) {
  const res = await fetch(`${getApiBaseUrl()}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { detail?: unknown; token?: string; email?: string };
  if (!res.ok) {
    const d = j.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? "Check your email and password and try again." : `Sign-in failed (${res.status})`);
  }
  return j as { token: string; email: string };
}

export const authApi = {
  config: async (): Promise<AuthConfig> => { const r = await fetch(`${getApiBaseUrl()}/auth/config`); if (!r.ok) throw new Error("no auth config"); return r.json(); },
  login: (email: string, password: string) => post("/auth/login", { email, password }),
  register: (email: string, password: string) => post("/auth/register", { email, password }),
};
