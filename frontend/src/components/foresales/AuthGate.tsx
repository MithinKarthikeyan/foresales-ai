import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { Wordmark } from "./Logo";
import { FireButton } from "./ui";
import { NorthernLightsCanvas } from "./NorthernLightsCanvas";
import { ThemeToggle } from "./ThemeToggle";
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
  const input = "h-11 w-full rounded-full border border-white/25 bg-white/[0.06] px-4 text-sm text-foreground shadow-[inset_0_1.5px_1px_rgb(255_255_255/0.30),inset_0_-1px_1px_rgb(0_0_0/0.20)] outline-none transition-[border-color,background-color,box-shadow] duration-150 focus:border-ember/75 focus:shadow-[inset_0_1.5px_1px_rgb(255_255_255/0.40),0_0_0_4px_rgb(16_185_129/0.18)] [html.light_&]:border-black/10 [html.light_&]:bg-white/75";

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
    <div className="relative grid min-h-screen place-items-center overflow-hidden p-4 sm:p-8" style={{ background: "var(--page)" }}>
      <NorthernLightsCanvas fixed />
      <div className="fixed right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="relative z-10 grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="hero-scrim text-[var(--hero-text)]">
          <Wordmark />
          <h1 className="mt-8 font-display text-[52px] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[76px]">Fore<br />Sales</h1>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-[var(--hero-text)]/85 dark:drop-shadow-[0_2px_12px_rgb(0_0_0/0.45)]">Sales intelligence: understand performance, anticipate demand and make smarter decisions.</p>
        </div>
        <div className="glass liquid-hero card-lift w-full max-w-sm rounded-[28px] p-6 text-foreground sm:p-7 lg:justify-self-end">
          <div className="mono-eyebrow mb-4 flex items-center justify-between text-muted-foreground">
            <span>ACCESS · WORKSPACE</span>
            <span className="inline-flex items-center gap-1.5 text-ember">
              <span className="h-1.5 w-1.5 rounded-full bg-current shadow-[0_0_8px_currentColor]" aria-hidden />
              Encrypted
            </span>
          </div>
          <div className="flex items-center gap-2.5">
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-glass-border bg-surface text-ember"><LockKeyhole className="h-[18px] w-[18px]" aria-hidden /></span>
              <div><h2 className="font-display text-[18px] font-semibold tracking-tight">{mode === "login" ? "Sign in" : "Create account"}</h2><p className="text-[12.5px] text-muted-foreground">{mode === "login" ? "Use the account your admin gave you" : "An admin approves new accounts"}</p></div>
            </div>
            <form onSubmit={submit} className="mt-5 space-y-3.5" noValidate>
              <div><label htmlFor="email" className="mb-1.5 block text-[12.5px] font-medium text-muted-foreground">Email</label>
                <input id="email" type="email" autoComplete="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div><label htmlFor="password" className="mb-1.5 block text-[12.5px] font-medium text-muted-foreground">Password{mode === "register" && " (at least 10 characters)"}</label>
                <input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 10 : undefined} className={input} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
              {notice && <p role="status" className="rounded-xl border border-ok-ink/20 bg-ok-soft px-3 py-2 text-[12.5px] text-ok-ink">{notice}</p>}
              {err && <p role="alert" className="rounded-xl border border-danger-ink/20 bg-danger-soft px-3 py-2 text-[12.5px] text-danger-ink">{err}</p>}
              <FireButton type="submit" className="h-11 w-full" disabled={busy || !email || !password}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</FireButton>
            </form>
            {registrationOpen && (
              <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(null); }} className="mt-4 w-full text-center text-[12.5px] text-muted-foreground underline hover:text-foreground">
                {mode === "login" ? "No account yet? Create one" : "Already have an account? Sign in"}
              </button>
            )}
        </div>
      </div>
    </div>
  );
}
