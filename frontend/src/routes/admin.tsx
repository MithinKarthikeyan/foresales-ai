import { createFileRoute } from "@tanstack/react-router";
import { LedNumber } from "@/components/foresales/Led";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, UserCheck, UserPlus, UserX } from "lucide-react";
import { toast } from "sonner";
import { DataTable, Empty, ErrorState, FireButton, GhostButton, Glass, Loading, PageHeader, Panel } from "@/components/foresales/ui";
import { adminApi, getToken, setToken, type AdminUser, type Role, type UserStatus } from "@/services/auth";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — ForeSales" }, { name: "description", content: "Approve, suspend, delete users and reset passwords." }] }),
  component: AdminPage,
});

const when = (t: number | null) => (t ? new Date(t * 1000).toLocaleString() : "never");
const BADGE: Record<UserStatus, string> = {
  active: "border-success/40 bg-success/10 text-success",
  pending: "border-warning/40 bg-warning/10 text-warning",
  suspended: "border-primary/40 bg-primary/10 text-primary",
};
const input = "h-9 rounded-lg border border-input bg-muted px-3 text-sm outline-none focus:border-primary/50";

function AdminPage() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: adminApi.me, retry: 0, enabled: !!getToken() });
  const isAdmin = me.data?.role === "admin";
  const users = useQuery({ queryKey: ["admin-users"], queryFn: adminApi.users, enabled: isAdmin, retry: 0 });
  const log = useQuery({ queryKey: ["admin-log"], queryFn: adminApi.log, enabled: isAdmin, retry: 0 });
  const [confirm, setConfirm] = useState<number | null>(null);
  const [reset, setReset] = useState<{ id: number; pw: string } | null>(null);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showResetPw, setShowResetPw] = useState(false);
  const [form, setForm] = useState({ email: "", password: "", role: "user" as Role });

  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-users"] }); qc.invalidateQueries({ queryKey: ["admin-log"] }); };
  const fail = (e: Error) => toast.error(e.message);
  const setStatus = useMutation({ mutationFn: (v: { id: number; status?: UserStatus; role?: Role }) => adminApi.update(v.id, { ...(v.status ? { status: v.status } : {}), ...(v.role ? { role: v.role } : {}) }), onSuccess: () => { refresh(); toast.success("Updated"); }, onError: fail });
  const remove = useMutation({ mutationFn: (id: number) => adminApi.remove(id), onSuccess: () => { setConfirm(null); refresh(); toast.success("User deleted"); }, onError: fail });
  const doReset = useMutation({ mutationFn: (v: { id: number; pw: string }) => adminApi.resetPassword(v.id, v.pw), onSuccess: () => { setReset(null); setShowResetPw(false); refresh(); toast.success("Password replaced. Tell the user the new password; they are signed out."); }, onError: fail });
  const create = useMutation({ mutationFn: () => adminApi.create(form.email, form.password, form.role), onSuccess: () => { setForm({ email: "", password: "", role: "user" }); setShowNewPw(false); refresh(); toast.success("User created"); }, onError: fail });

  if (!getToken()) return <><PageHeader title="Admin" /><Panel title="Sign in required"><Empty label="Sign in with an admin account to manage users." /></Panel></>;
  if (me.isLoading) return <Loading className="min-h-96" />;
  if (!isAdmin) return <><PageHeader title="Admin" /><Panel title="Admins only"><Empty label="Your account is not an admin." /></Panel></>;

  const rows = (users.data?.users ?? []).map((u) => ({ ...u }));
  const counts = users.data?.counts;
  const isMe = (u: AdminUser) => u.email === me.data?.email;

  const renderUserActions = (u: AdminUser) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {u.status !== "active" && <GhostButton className="h-8 px-2.5 text-xs" onClick={() => setStatus.mutate({ id: u.id, status: "active" })}><UserCheck className="h-3.5 w-3.5" aria-hidden /> {u.status === "pending" ? "Approve" : "Reactivate"}</GhostButton>}
      {u.status === "active" && !isMe(u) && <GhostButton className="h-8 px-2.5 text-xs" onClick={() => setStatus.mutate({ id: u.id, status: "suspended" })}><UserX className="h-3.5 w-3.5" aria-hidden /> Suspend</GhostButton>}
      {!isMe(u) && <GhostButton className="h-8 px-2.5 text-xs" onClick={() => setStatus.mutate({ id: u.id, role: u.role === "admin" ? "user" : "admin" })}>{u.role === "admin" ? "Remove admin" : "Make admin"}</GhostButton>}
      <GhostButton className="h-8 px-2.5 text-xs" onClick={() => { setReset({ id: u.id, pw: "" }); setShowResetPw(false); }}><KeyRound className="h-3.5 w-3.5" aria-hidden /> Password</GhostButton>
      {!isMe(u) && (confirm === u.id
        ? <GhostButton className="h-8 border-primary/60 px-2.5 text-xs text-primary" onClick={() => remove.mutate(u.id)}>Really delete?</GhostButton>
        : <GhostButton className="h-8 px-2.5 text-xs" aria-label={`Delete ${u.email}`} onClick={() => { setConfirm(u.id); setTimeout(() => setConfirm(null), 4000); }}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete</GhostButton>)}
      {reset?.id === u.id && (
        <form className="flex w-full flex-wrap items-center gap-1.5 pt-1" onSubmit={(e) => { e.preventDefault(); doReset.mutate(reset); }}>
          <div className="relative">
            <input aria-label={`New password for ${u.email}`} autoFocus type={showResetPw ? "text" : "password"} minLength={10} required placeholder="New password (10+)" className={`${input} h-8 w-48 pr-8 font-mono text-xs`} value={reset.pw} onChange={(e) => setReset({ id: u.id, pw: e.target.value })} autoComplete="new-password" />
            <button type="button" onClick={() => setShowResetPw((v) => !v)} aria-label={showResetPw ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              {showResetPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
          <FireButton type="submit" className="h-8 px-3 text-xs" disabled={doReset.isPending}>Set</FireButton>
          <GhostButton type="button" className="h-8 px-2 text-xs" onClick={() => setReset(null)}>Cancel</GhostButton>
        </form>
      )}
    </div>
  );

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader title="Admin" subtitle="Control who can use ForeSales. Passwords are stored as hashes, so they cannot be viewed, only replaced."
        led={{ text: users.data ? String(users.data.users.length) : null, loading: users.isLoading, label: "Accounts" }}>
        <GhostButton onClick={() => { setToken(null); qc.clear(); }}>Sign out</GhostButton>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-3">
        {(["pending", "active", "suspended"] as UserStatus[]).map((s) => (
          <Panel key={s} title={s === "pending" ? "Waiting for approval" : s === "active" ? "Active users" : "Suspended"}><LedNumber text={counts ? String(counts[s] ?? 0) : null} label={`${s} users: ${counts?.[s] ?? "not available"}`} className="kpi-3d text-[40px]" /></Panel>
        ))}
      </div>

      <Panel title="Add a user" subtitle="Created active right away. Share the password with them yourself.">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="w-full sm:w-64"><label htmlFor="n-email" className="mb-1.5 block text-xs text-muted-foreground">Email</label><input id="n-email" type="email" required className={`${input} w-full`} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div className="w-full sm:w-56">
            <label htmlFor="n-pw" className="mb-1.5 block text-xs text-muted-foreground">Password (10+ characters)</label>
            <div className="relative">
              <input id="n-pw" type={showNewPw ? "text" : "password"} required minLength={10} className={`${input} w-full pr-9 font-mono`} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
              <button type="button" onClick={() => setShowNewPw((v) => !v)} aria-label={showNewPw ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div><label htmlFor="n-role" className="mb-1.5 block text-xs text-muted-foreground">Role</label><select id="n-role" className={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}><option value="user">User</option><option value="admin">Admin</option></select></div>
          <FireButton type="submit" disabled={create.isPending}><UserPlus className="h-4 w-4" aria-hidden /> Add user</FireButton>
        </form>
      </Panel>

      <Panel title="Users" subtitle="Suspending, deleting or changing a password signs that person out immediately.">
        {users.isLoading ? <Loading /> : users.isError ? <ErrorState error={users.error} onRetry={() => users.refetch()} /> : !rows.length ? <Empty label="No users yet" /> : (
          <>
            <div className="hidden lg:block">
              <DataTable rows={rows} pageSize={10}
                columns={[
                  { key: "email", label: "User ID (email)", render: (u) => <span>{u.email}{isMe(u) && <span className="ml-2 text-[10px] text-muted-foreground">(you)</span>}</span> },
                  { key: "role", label: "Role", render: (u) => <span className="inline-flex items-center gap-1">{u.role === "admin" && <ShieldCheck className="h-3.5 w-3.5 text-ember" aria-hidden />}{u.role}</span> },
                  { key: "status", label: "Status", render: (u) => <span className={`rounded-full border px-2 py-0.5 text-[11px] ${BADGE[u.status]}`}>{u.status}</span> },
                  { key: "created", label: "Joined", render: (u) => <span className="text-xs text-muted-foreground">{when(u.created)}</span> },
                  { key: "last_login", label: "Last sign-in", render: (u) => <span className="text-xs text-muted-foreground">{when(u.last_login)}</span> },
                  { key: "id", label: "Actions", render: renderUserActions },
                ]} />
            </div>
            <ul className="grid gap-3 lg:hidden">
              {rows.map((u) => (
                <li key={u.id}>
                  <Glass className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 break-all text-sm font-medium">{u.email}{isMe(u) && <span className="ml-1.5 text-[10px] text-muted-foreground">(you)</span>}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] ${BADGE[u.status]}`}>{u.status}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">{u.role === "admin" && <ShieldCheck className="h-3.5 w-3.5 text-ember" aria-hidden />}{u.role}</span>
                      <span>Joined: {when(u.created)}</span>
                      <span>Last sign-in: {when(u.last_login)}</span>
                    </div>
                    {renderUserActions(u)}
                  </Glass>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <Panel title="Activity log" subtitle="Sign-ups and every admin action">
        {log.isLoading ? <Loading className="min-h-24" /> : !log.data?.events.length ? <Empty label="Nothing yet" className="min-h-24" /> : (
          <ul className="divide-y divide-border text-sm">
            {log.data.events.slice(0, 30).map((e, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-2"><span className="break-words"><span className="font-medium">{e.actor}</span> {e.action}{e.target && e.target !== e.actor ? <> → <span className="text-muted-foreground">{e.target}</span></> : null}</span><span className="text-xs text-muted-foreground">{when(e.ts)}</span></li>)}
          </ul>
        )}
      </Panel>
    </div>
  );
}
