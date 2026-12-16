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

export type AuthConfig = { required: boolean; registration_open: boolean; approval_required?: boolean };
export type Role = "user" | "admin";
export type UserStatus = "pending" | "active" | "suspended";
export type AdminUser = { id: number; email: string; role: Role; status: UserStatus; created: number; last_login: number | null };
export type AuditEvent = { ts: number; actor: string; action: string; target: string | null };

async function post(path: string, body: unknown) {
  const res = await fetch(`${getApiBaseUrl()}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { detail?: unknown; token?: string; email?: string; status?: string; message?: string; role?: Role };
  if (!res.ok) {
    const d = j.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? "Check your email and password and try again." : `Sign-in failed (${res.status})`);
  }
  return j as { token?: string; email: string; status?: string; message?: string; role?: Role };
}

export const authApi = {
  config: async (): Promise<AuthConfig> => { const r = await fetch(`${getApiBaseUrl()}/auth/config`); if (!r.ok) throw new Error("no auth config"); return r.json(); },
  login: (email: string, password: string) => post("/auth/login", { email, password }),
  register: (email: string, password: string) => post("/auth/register", { email, password }),
};

/** Authenticated JSON call used by the admin page. */
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() ?? ""}` }, body: body === undefined ? null : JSON.stringify(body),
  });
  const j = (await res.json().catch(() => ({}))) as { detail?: unknown };
  if (res.status === 401) setToken(null);               // session ended (suspended, deleted, password changed)
  if (!res.ok) throw new Error(typeof j.detail === "string" ? j.detail : `Request failed (${res.status})`);
  return j as T;
}

export const adminApi = {
  me: () => call<{ email: string; role: Role }>("GET", "/auth/me"),
  users: () => call<{ users: AdminUser[]; counts: Record<UserStatus, number> }>("GET", "/admin/users"),
  create: (email: string, password: string, role: Role) => call<AdminUser>("POST", "/admin/users", { email, password, role }),
  update: (id: number, patch: { status?: UserStatus; role?: Role }) => call<AdminUser>("PATCH", `/admin/users/${id}`, patch),
  resetPassword: (id: number, password: string) => call<{ ok: boolean }>("POST", `/admin/users/${id}/password`, { password }),
  remove: (id: number) => call<{ ok: boolean }>("DELETE", `/admin/users/${id}`),
  log: () => call<{ events: AuditEvent[] }>("GET", "/admin/log"),
  changeOwnPassword: (current_password: string, new_password: string) => call<{ token: string }>("POST", "/auth/change-password", { current_password, new_password }),
};
