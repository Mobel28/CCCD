"use client";

import Link from "next/link";
import { ReactNode, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, TimelineItem, User, UserNotification } from "@/lib/api";

const statusStyles: Record<string, string> = {
  pending_ai_match: "bg-slate-100 text-slate-600",
  awaiting_marketing_decision: "bg-amber-100 text-amber-800",
  closed_reused: "bg-violet-100 text-violet-800",
  assigned: "bg-blue-100 text-blue-800",
  in_progress: "bg-cyan-100 text-cyan-800",
  submitted: "bg-indigo-100 text-indigo-800",
  in_review: "bg-orange-100 text-orange-800",
  changes_requested: "bg-rose-100 text-rose-800",
  completed: "bg-emerald-100 text-emerald-800",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${statusStyles[status] || "bg-slate-100 text-slate-600"}`}>
    {status.replaceAll("_", " ")}
  </span>;
}

export function PriorityBadge({ priority, daysUntilDeadline }: { priority: "high" | "normal"; daysUntilDeadline: number }) {
  if (priority !== "high") return null;
  const dueText = daysUntilDeadline < 0 ? `Overdue ${Math.abs(daysUntilDeadline)}d` :
    daysUntilDeadline === 0 ? "Due today" : `${daysUntilDeadline}d left`;
  return <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800 motion-reduce:animate-none">
    <span aria-hidden="true">!</span> High priority · {dueText}
  </span>;
}

export function StatCard({ label, value, note, icon }: { label: string; value: string | number; note?: string; icon: string }) {
  return <div className="panel p-5"><div className="flex items-start justify-between"><div><p className="text-sm text-muted">{label}</p><p className="mt-2 text-3xl font-bold tracking-tight">{value}</p></div><span className="rounded-xl bg-mint px-3 py-2 text-xl">{icon}</span></div>{note && <p className="mt-3 text-xs text-muted">{note}</p>}</div>;
}

export function Timeline({ items }: { items: TimelineItem[] }) {
  return <div className="space-y-0">{items.length ? items.map((item, index) => <div key={item.id} className="relative flex gap-3 pb-5">
    {index < items.length - 1 && <span className="absolute left-[7px] top-4 h-full w-px bg-slate-200" />}
    <span className="relative mt-1 h-4 w-4 shrink-0 rounded-full border-[3px] border-forest bg-white" />
    <div><p className="text-sm font-semibold capitalize">{item.action.replaceAll("_", " ")}</p><p className="mt-1 text-sm text-slate-600">{item.details}</p><p className="mt-1 text-xs text-muted">{item.actor_name} · {new Date(item.created_at).toLocaleString()}</p></div>
  </div>) : <p className="text-sm text-muted">No activity recorded yet.</p>}</div>;
}

export function DataTable({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-slate-100">{headers.map(header => <th key={header} className="px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{header}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

export function Row({ children }: { children: React.ReactNode }) {
  return <tr className="border-b border-slate-50 last:border-0 [&>td]:px-4 [&>td]:py-4">{children}</tr>;
}

function NotificationBell({ role }: { role: User["role"] }) {
  const router = useRouter();
  const [items, setItems] = useState<UserNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = await api<{ items: UserNotification[]; unread_count: number }>("/notifications");
        if (active) { setItems(result.items); setUnread(result.unread_count); setError(""); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load notifications");
      }
    }
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 10000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  async function openItem(item: UserNotification) {
    setOpen(false);
    if (!item.is_read) {
      try {
        await api(`/notifications/${item.id}/read`, { method: "POST" });
        setItems(current => current.map(value => value.id === item.id ? { ...value, is_read: true } : value));
        setUnread(current => Math.max(0, current - 1));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not mark notification as read");
      }
    }
    if (item.request_id) {
      const path = role === "designer"
        ? `/designer/tasks/${item.request_id}`
        : role === "marketing" ? `/marketing/requests/${item.request_id}` : `/admin/requests/${item.request_id}`;
      router.push(path);
    } else if (role === "super_admin" && item.kind === "support") {
      window.dispatchEvent(new Event("textileflow:open-help-inbox"));
      router.push("/admin/inbox?tab=help");
    }
  }

  return <div className="relative">
    <button type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => setOpen(value => !value)} className="relative grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
      {unread > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-5 text-white">{unread > 99 ? "99+" : unread}</span>}
    </button>
    {open && <div className="absolute right-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><p className="text-sm font-bold">Notifications</p><span className="text-xs text-muted">{unread} unread</span></div>
      {error && <p className="px-4 pt-3 text-xs text-rose-700">{error}</p>}
      <div className="max-h-96 overflow-y-auto">
        {items.length ? items.map(item => <button key={item.id} type="button" onClick={() => openItem(item)} className={`block w-full border-b border-slate-50 px-4 py-3 text-left transition hover:bg-slate-50 ${item.is_read ? "bg-white" : "bg-mint/40"}`}>
          <span className="flex items-start gap-2"><i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.is_read ? "bg-slate-200" : "bg-forest"}`} /><span><span className="block text-sm font-medium text-ink">{item.message}</span><span className="mt-1 block text-[11px] text-muted">{new Date(item.created_at).toLocaleString()}</span></span></span>
        </button>) : <p className="px-4 py-8 text-center text-sm text-muted">You’re all caught up.</p>}
      </div>
    </div>}
  </div>;
}

export function Shell({ role, children }: { role: User["role"]; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [hash, setHash] = useState("");
  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);
    updateHash();
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, []);
  const config = {
    marketing: {
      label: "Marketing & Sales", title: "Commercial workspace",
      links: [["/marketing", "Overview"], ["/marketing#requests", "Requests"], ["/marketing/designs", "Design library"], ["/marketing/profile", "My profile"], ["/marketing/help", "Help desk"]],
    },
    designer: {
      label: "Design team", title: "Design studio",
      links: [["/designer", "My tasks"], ["/designer/designs", "My designs"], ["/designer/profile", "My profile"], ["/designer/help", "Help desk"]],
    },
    super_admin: {
      label: "Administration", title: "Operations overview",
      links: [["/admin", "Dashboard"], ["/admin#requests", "All requests"], ["/admin#team", "Team & workload"], ["/admin#access", "User access"], ["/admin/inbox", "Inbox"], ["/admin/designs", "Design library"]],
    },
  }[role];
  const logout = () => { localStorage.removeItem("textileflow_token"); localStorage.removeItem("textileflow_user"); router.replace("/login"); };
  return <div className="min-h-screen md:flex">
    <aside className="w-full border-b border-slate-200 bg-white p-5 md:fixed md:inset-y-0 md:w-64 md:border-b-0 md:border-r">
      <Link href={`/${role === "super_admin" ? "admin" : role}`} className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest text-lg font-bold text-white">T</span><span><b className="block tracking-tight">TextileFlow</b><small className="text-muted">{config.label}</small></span></Link>
      <nav className="mt-9 flex gap-2 overflow-auto md:flex-col">
        {config.links.map(([href, label]) => {
          const route = href.split("#")[0];
          const active = pathname === route && (href.includes("#") ? hash === href.slice(route.length) : !hash);
          return <Link key={`${href}-${label}`} href={href} onClick={() => setHash(href.includes("#") ? href.slice(route.length) : "")} className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${active ? "bg-mint text-forest" : "text-slate-600 hover:bg-slate-50"}`}>{label}</Link>;
        })}
      </nav>
      <button onClick={logout} className="mt-6 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-500 hover:bg-slate-50 md:absolute md:bottom-5 md:left-5">Sign out ↗</button>
    </aside>
    <main className="min-h-screen w-full p-5 md:ml-64 md:p-9"><header className="mb-7 flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-forest">{config.title}</p></div><div className="flex items-center gap-3"><NotificationBell role={role} /><div className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-500 shadow-sm">Workspace · {config.label}</div></div></header>{children}</main>
  </div>;
}

export function RoleGuard({ role, children }: { role: User["role"]; children: (user: User) => React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!localStorage.getItem("textileflow_token")) { router.replace("/login"); return; }
    api<User>("/auth/me").then(me => {
      if (me.role !== role) {
        router.replace(me.role === "super_admin" ? "/admin" : `/${me.role}`);
        return;
      }
      setUser(me);
    }).catch(() => { localStorage.removeItem("textileflow_token"); router.replace("/login"); setError("Session expired"); });
  }, [role, router]);
  if (error || !user) return <div className="grid min-h-screen place-items-center text-sm text-muted">{error || "Loading your workspace…"}</div>;
  return <>{children(user)}</>;
}

export function PageTitle({ eyebrow, title, description, action }: { eyebrow?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div>{eyebrow && <p className="mb-2 text-xs font-bold uppercase tracking-widest text-forest">{eyebrow}</p>}<h1 className="text-3xl font-bold tracking-tight">{title}</h1>{description && <p className="mt-2 text-sm text-muted">{description}</p>}</div>{action}</div>;
}

export function useToast() {
  const [message, setMessage] = useState("");
  useEffect(() => { if (!message) return; const timeout = setTimeout(() => setMessage(""), 3500); return () => clearTimeout(timeout); }, [message]);
  return { message, setMessage, toast: message ? <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-ink px-5 py-3 text-sm text-white shadow-xl">{message}</div> : null };
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="py-12 text-center"><div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-xl">✳</div><p className="font-semibold">{title}</p><p className="mt-1 text-sm text-muted">{text}</p></div>;
}

export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <section className="panel"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="font-bold">{title}</h2>{action}</div><div className="p-5">{children}</div></section>;
}
