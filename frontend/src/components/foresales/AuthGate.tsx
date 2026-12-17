import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { Wordmark } from "./Logo";
import { FireButton } from "./ui";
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
  // The card is always white (also in the dark theme), so its colours are fixed rather than theme tokens.
  const input = "h-11 w-full rounded-xl border border-black/10 bg-[#F5F5F7] px-3.5 text-sm text-[#111113] outline-none focus:border-[#C2410C]/60 focus:bg-white";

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
    <div className="hero-bg hero-drift relative grid min-h-screen place-items-center overflow-hidden p-4 sm:p-8">
      <div className="grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="hero-scrim text-white">
          <Wordmark />
          <h1 className="mt-8 text-[52px] font-bold leading-[0.95] tracking-[-0.045em] sm:text-[76px]">Fore<br />Sales</h1>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-[var(--hero-muted)]">Sales intelligence: understand performance, anticipate demand and make smarter decisions.</p>
        </div>
        <div className="w-full max-w-sm rounded-[28px] bg-white p-6 text-[#111113] shadow-[0_40px_90px_-30px_rgb(0_0_0/0.7)] sm:p-7 lg:justify-self-end">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-black/10 bg-[#F0F0F2]"><LockKeyhole className="h-[18px] w-[18px]" aria-hidden /></span>
            <div><h2 className="text-[18px] font-semibold tracking-tight">{mode === "login" ? "Sign in" : "Create account"}</h2><p className="text-[12.5px] text-[#5F5F67]">{mode === "login" ? "Use the account your admin gave you" : "An admin approves new accounts"}</p></div>
          </div>
          <form onSubmit={submit} className="mt-5 space-y-3.5" noValidate>
            <div><label htmlFor="email" className="mb-1.5 block text-[12.5px] font-medium text-[#5F5F67]">Email</label>
              <input id="email" type="email" autoComplete="email" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><label htmlFor="password" className="mb-1.5 block text-[12.5px] font-medium text-[#5F5F67]">Password{mode === "register" && " (at least 10 characters)"}</label>
              <input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 10 : undefined} className={input} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            {notice && <p role="status" className="rounded-xl bg-[#E4F4E9] px-3 py-2 text-[12.5px] text-[#1F7A3F]">{notice}</p>}
            {err && <p role="alert" className="rounded-xl bg-[#FDECEC] px-3 py-2 text-[12.5px] text-[#B42318]">{err}</p>}
            <FireButton type="submit" className="h-11 w-full" disabled={busy || !email || !password}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</FireButton>
          </form>
          {registrationOpen && (
            <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(null); }} className="mt-4 w-full text-center text-[12.5px] text-[#5F5F67] underline">
              {mode === "login" ? "No account yet? Create one" : "Already have an account? Sign in"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
