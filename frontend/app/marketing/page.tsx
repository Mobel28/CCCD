"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { api, WorkRequest } from "@/lib/api";
import { EmptyState, PageTitle, PriorityBadge, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";

const initialForm = {
  title: "", customer_name: "", product_type: "saree", fabric: "", gsm: "",
  colors: "", pattern_style: "", quantity: "", deadline: "", description: "",
};

function MarketingHome() {
  const [requests, setRequests] = useState<WorkRequest[]>([]);
  const [form, setForm] = useState(initialForm);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast, setMessage } = useToast();
  async function load() { setRequests(await api<WorkRequest[]>("/requests")); }
  useEffect(() => { load().catch(error => setMessage(error.message)); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      const created = await api<{ id: number }>("/requests", { method: "POST", body: JSON.stringify({
        ...form, gsm: form.gsm ? Number(form.gsm) : null, quantity: Number(form.quantity),
      }) });
      setMessage("Request created. AI matching is ready for review.");
      setForm(initialForm); setShowForm(false); await load();
      window.location.assign(`/marketing/requests/${created.id}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create request"); }
    finally { setBusy(false); }
  }
  const awaiting = requests.filter(row => row.status === "awaiting_marketing_decision").length;
  const active = requests.filter(row => ["assigned", "in_progress", "changes_requested"].includes(row.status)).length;
  const orderedRequests = [...requests].sort((left, right) => Number(right.priority === "high") - Number(left.priority === "high")
    || left.days_until_deadline - right.days_until_deadline);
  return <Shell role="marketing"><PageTitle eyebrow="Marketing & sales" title="Your design requests" description="Create briefs, review AI matches, and track designs through approval."
    action={<button className="button" onClick={() => setShowForm(value => !value)}>{showForm ? "Close form" : "+ New request"}</button>} />
    <div className="mb-6 grid gap-4 sm:grid-cols-3">
      <div className="panel p-5"><p className="text-sm text-muted">Requests you own</p><p className="mt-2 text-3xl font-bold">{requests.length}</p></div>
      <div className="panel p-5"><p className="text-sm text-muted">AI matches to review</p><p className="mt-2 text-3xl font-bold">{awaiting}</p></div>
      <div className="panel p-5"><p className="text-sm text-muted">With design team</p><p className="mt-2 text-3xl font-bold">{active}</p></div>
    </div>
    {showForm && <Section title="New customer brief">
      <form className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
        <div><label className="label">Request title</label><input className="field" required minLength={3} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Resort collection towels" /></div>
        <div><label className="label">Customer name</label><input className="field" required value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} /></div>
        <div><label className="label">Product type</label><select className="field" value={form.product_type} onChange={e => setForm({ ...form, product_type: e.target.value })}>{["saree", "shirting", "towel", "upholstery", "curtain", "pillow", "cushions", "beddings", "other"].map(value => <option key={value}>{value}</option>)}</select></div>
        <div><label className="label">Fabric</label><input className="field" required value={form.fabric} onChange={e => setForm({ ...form, fabric: e.target.value })} placeholder="Cotton, linen blend…" /></div>
        <div><label className="label">GSM (optional)</label><input className="field" type="number" min="1" value={form.gsm} onChange={e => setForm({ ...form, gsm: e.target.value })} /></div>
        <div><label className="label">Production quantity (units)</label><input className="field" type="number" min="1" required value={form.quantity} onChange={e => setForm({ ...form, quantity: e.target.value })} placeholder="e.g. 500" /></div>
        <div><label className="label">Colors</label><input className="field" required value={form.colors} onChange={e => setForm({ ...form, colors: e.target.value })} placeholder="Indigo, cream" /></div>
        <div><label className="label">Pattern / style</label><input className="field" required value={form.pattern_style} onChange={e => setForm({ ...form, pattern_style: e.target.value })} placeholder="Stripes, floral…" /></div>
        <div><label className="label">Deadline</label><input className="field" type="date" required min={new Date().toISOString().slice(0, 10)} value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })} /></div>
        <div className="md:col-span-2"><label className="label">Customer requirements</label><textarea className="field min-h-24" required value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Describe intended use, hand-feel, finish, and any non-negotiables." /></div>
        <div className="flex justify-end gap-3 md:col-span-2"><button type="button" className="button-secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="button" disabled={busy}>{busy ? "Finding matches…" : "Create & find matches"}</button></div>
      </form>
    </Section>}
    <div id="requests" className="section-anchor"><Section title="Your requests">
      {requests.length ? <div className="divide-y divide-slate-100">{orderedRequests.map(row => <Link key={row.id} href={`/marketing/requests/${row.id}`} className={`flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0 hover:bg-slate-50/70 ${row.priority === "high" ? "rounded-xl bg-rose-50/60 px-3" : ""}`}>
        <div><p className="font-semibold">{row.title}</p><p className="mt-1 text-xs text-muted">{row.customer_name} · {row.product_type} · Due {row.deadline}{row.assigned_designer_name ? ` · ${row.assigned_designer_name}` : ""}</p></div><div className="flex flex-wrap items-center justify-end gap-2"><PriorityBadge priority={row.priority} daysUntilDeadline={row.days_until_deadline} /><StatusBadge status={row.status} /><span className="text-muted">→</span></div>
      </Link>)}</div> : <EmptyState title="No requests yet" text="Create a customer brief to begin the design workflow." />}
    </Section></div>{toast}</Shell>;
}

export default function MarketingPage() {
  return <RoleGuard role="marketing">{() => <MarketingHome />}</RoleGuard>;
}
