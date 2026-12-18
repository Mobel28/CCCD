"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, DesignerTask } from "@/lib/api";
import { EmptyState, PageTitle, PriorityBadge, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";

const tabs = [
  ["all", "All tasks"], ["assigned", "New"], ["in_progress", "In progress"],
  ["changes_requested", "Changes requested"], ["in_review", "Submitted"], ["completed", "Completed"],
];

function DesignerHome({ name }: { name: string }) {
  const [tasks, setTasks] = useState<DesignerTask[]>([]);
  const [tab, setTab] = useState("all");
  const { toast, setMessage } = useToast();
  useEffect(() => { api<DesignerTask[]>("/tasks").then(setTasks).catch(error => setMessage(error.message)); }, []);
  const filtered = useMemo(() => (tab === "all" ? tasks : tasks.filter(task => task.status === tab))
    .sort((left, right) => Number(right.priority === "high") - Number(left.priority === "high")
      || left.days_until_deadline - right.days_until_deadline), [tasks, tab]);
  return <Shell role="designer">
    <PageTitle eyebrow="Design studio" title={`Good work, ${name.split(" ")[0]}.`} description="Your assigned briefs, feedback, and delivery queue." />
    <div className="mb-6 grid gap-4 sm:grid-cols-3">
      <div className="panel p-5"><p className="text-sm text-muted">Active tasks</p><p className="mt-2 text-3xl font-bold">{tasks.filter(task => ["assigned", "in_progress", "changes_requested"].includes(task.status)).length}</p></div>
      <div className="panel p-5"><p className="text-sm text-muted">Awaiting review</p><p className="mt-2 text-3xl font-bold">{tasks.filter(task => task.status === "in_review").length}</p></div>
      <div className="panel p-5"><p className="text-sm text-muted">Completed</p><p className="mt-2 text-3xl font-bold">{tasks.filter(task => task.status === "completed").length}</p></div>
    </div>
    <div id="tasks" className="section-anchor"><Section title="My task queue">
      <div className="mb-5 flex gap-2 overflow-auto border-b border-slate-100 pb-3">{tabs.map(([value, label]) => <button key={value} onClick={() => setTab(value)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${tab === value ? "bg-forest text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}>{label}{value === "changes_requested" && tasks.some(task => task.status === value) ? " !" : ""}</button>)}</div>
      {filtered.length ? <div className="grid gap-3 md:grid-cols-2">{filtered.map(task => <Link key={task.id} href={`/designer/tasks/${task.id}`} className={`rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:shadow-card ${task.priority === "high" ? "border-rose-200 bg-rose-50/40" : task.status === "changes_requested" ? "border-amber-200 bg-amber-50/40" : "border-slate-200"}`}>
        <div className="flex items-start justify-between gap-3"><div><p className="font-bold">{task.title}</p><p className="mt-1 text-xs capitalize text-muted">{task.product_type} · {task.fabric}{task.gsm ? ` · ${task.gsm} GSM` : ""}</p></div><div className="flex flex-col items-end gap-2"><PriorityBadge priority={task.priority} daysUntilDeadline={task.days_until_deadline} /><StatusBadge status={task.status} /></div></div>
        {task.status === "changes_requested" && <p className="mt-4 rounded-xl bg-rose-100 px-3 py-2 text-xs font-semibold text-rose-800">Reviewer feedback needs your attention</p>}
        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-muted"><span>Due {task.deadline}</span><span className="font-semibold text-forest">Open task →</span></div>
      </Link>)}</div> : <EmptyState title={tab === "all" ? "No tasks assigned" : "Nothing in this stage"} text="New design requests assigned to you will appear here." />}
    </Section></div>{toast}</Shell>;
}

export default function DesignerPage() {
  return <RoleGuard role="designer">{user => <DesignerHome name={user.name} />}</RoleGuard>;
}
