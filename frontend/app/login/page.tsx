"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api, User } from "@/lib/api";

const demoAccounts = [
  { role: "Super admin", email: "admin@ccds.com", password: "admin123" },
  { role: "Marketing 1", email: "sales1@ccds.com", password: "sales123" },
  { role: "Marketing 2", email: "sales2@ccds.com", password: "sales123" },
  { role: "Designer 1", email: "designer1@ccds.com", password: "design123" },
  { role: "Designer 2", email: "designer2@ccds.com", password: "design123" },
  { role: "Designer 3", email: "designer3@ccds.com", password: "design123" },
  { role: "Designer 4", email: "designer4@ccds.com", password: "design123" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ access_token: string; user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("textileflow_token", result.access_token);
      localStorage.setItem("textileflow_user", JSON.stringify(result.user));
      router.replace(result.user.role === "super_admin" ? "/admin" : `/${result.user.role}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return <main className="min-h-screen bg-gradient-to-br from-emerald-50 via-slate-50 to-amber-50 px-4 py-12">
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_.85fr] lg:items-center">
      <section>
        <div className="mb-6 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-forest text-xl font-bold text-white">T</span><div><h1 className="text-2xl font-bold tracking-tight">TextileFlow</h1><p className="text-sm text-muted">Design workflow, connected.</p></div></div>
        <h2 className="max-w-xl text-4xl font-bold tracking-tight text-ink">From customer brief to approved textile design.</h2>
        <p className="mt-4 max-w-xl leading-7 text-slate-600">Coordinate product requirements, design work, reviews, and delivery in one place.</p>
      </section>
      <section className="panel p-6 sm:p-8">
        <h2 className="text-xl font-bold">Sign in</h2>
        <p className="mt-1 text-sm text-muted">Use your TextileFlow account to continue.</p>
        <form className="mt-6 space-y-4" onSubmit={signIn}>
          <div><label className="label" htmlFor="login-email">Email address</label><input id="login-email" className="field" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></div>
          <div><label className="label" htmlFor="login-password">Password</label><input id="login-password" className="field" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></div>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
          <button className="button w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <div className="mt-6 border-t border-slate-100 pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Demo accounts · click to fill</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {demoAccounts.map(account => <button key={account.email} type="button" className="rounded-xl border border-slate-200 px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:border-forest hover:bg-mint" onClick={() => { setEmail(account.email); setPassword(account.password); setError(""); }}>
              {account.role}
            </button>)}
          </div>
        </div>
      </section>
    </div>
  </main>;
}
