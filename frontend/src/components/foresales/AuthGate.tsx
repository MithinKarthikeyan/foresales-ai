import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { Logo } from "./Logo";
import { FireButton, Glass } from "./ui";
import { authApi, getToken, onAuthChange, setToken, takeSignOutReason } from "@/services/auth";

const useToken = () => useSyncExternalStore(onAuthChange, getToken, () => null);

/** Shows the app, or a sign-in form when the backend says logins are required. */
export function AuthGate({ children }: { children: ReactNode }) {
  const token = useToken();
  const cfg = useQuery({ queryKey: ["auth-config"], queryFn: authApi.config, retry: 0, staleTime: 60_000, refetchOnWindowFocus: false });
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || cfg.isLoading) return <div className="grid min-h-screen place-items-center"><div className="skeleton h-10 w-48" role="status" aria-label="Loading" /></div>;
  // If the backend is unreachable the normal pages show their own error states with a Retry button.
  if (cfg.data?.required && !token) return <LoginScreen registrationOpen={cfg.data.registration_open} />;
  return <>{children}</>;
}

function LoginScreen({ registrationOpen }: { registrationOpen: boolean }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(() => takeSignOutReason());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const input = "h-10 w-full rounded-lg border border-input bg-muted px-3 text-sm outline-none focus:border-primary/50";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null); setNotice(null);
    try {
      const r = mode === "login" ? await authApi.login(email, password) : await authApi.register(email, password);
      if (!r.token) { setNotice(r.message ?? "Account created. An admin must approve it before you can sign in."); setMode("login"); setPassword(""); return; }
      qc.clear();
      setToken(r.token);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="ambient grid min-h-screen place-items-center p-4">
      <Glass className="w-full max-w-sm p-6">
        <Logo />
        <h1 className="mt-6 flex items-center gap-2 text-xl font-semibold"><LockKeyhole className="h-4 w-4 text-ember" aria-hidden />{mode === "login" ? "Sign in" : "Create account"}</h1>
        <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
          <div><label htmlFor="email" className="mb-1.5 block text-xs text-muted-foreground">Email</label>
            <input id="email" type="email" autoComplete="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><label htmlFor="password" className="mb-1.5 block text-xs text-muted-foreground">Password{mode === "register" && " (at least 10 characters)"}</label>
            <input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 10 : undefined} className={input} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-foreground">{notice}</p>}
          {err && <p role="alert" className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">{err}</p>}
          <FireButton type="submit" className="w-full" disabled={busy || !email || !password}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</FireButton>
        </form>
        {registrationOpen && (
          <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(null); }} className="mt-4 w-full text-center text-xs text-muted-foreground underline">
            {mode === "login" ? "No account yet? Create one" : "Already have an account? Sign in"}
          </button>
        )}
      </Glass>
    </div>
  );
}
