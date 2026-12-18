"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, User, WorkRequest } from "@/lib/api";
import { DataTable, EmptyState, PageTitle, RoleGuard, Row, Section, Shell, StatCard, StatusBadge, useToast } from "@/components/ui";

type AdminStats = {
  total_requests: number;
  completed: number;
  in_progress: number;
  awaiting_review: number;
  reused_count: number;
  saved_percent: number;
};

type Workload = {
  designer_id: number;
  designer_name: string;
  is_active: boolean;
  open_tasks: number;
  changes_requested: number;
  completed_tasks: number;
};

function AdminHome() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [requests, setRequests] = useState<WorkRequest[]>([]);
  const [workload, setWorkload] = useState<Workload[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newUser, setNewUser] = useState({ name: "", email: "", password: "", role: "designer" });
  const { toast, setMessage } = useToast();

  const load = useCallback(async () => {
    const [statsData, requestData, workloadData, userData] = await Promise.all([
      api<AdminStats>("/admin/stats"),
      api<WorkRequest[]>("/admin/requests"),
      api<Workload[]>("/admin/workload"),
      api<User[]>("/admin/users"),
    ]);
    setStats(statsData);
    setRequests(requestData);
    setWorkload(workloadData);
    setUsers(userData);
    setError("");
  }, []);

  useEffect(() => {
    load().catch(reason => setError(reason instanceof Error ? reason.message : "Could not load admin dashboard"))
      .finally(() => setLoading(false));
  }, [load]);

  async function createUser(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/admin/users", { method: "POST", body: JSON.stringify(newUser) });
      setNewUser({ name: "", email: "", password: "", role: "designer" });
      setShowCreateUser(false);
      await load();
      setMessage("Team member created.");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not create user");
    } finally {
      setBusy(false);
    }
  }

  async function toggleUser(user: User) {
    try {
      await api(`/admin/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !user.is_active }),
      });
      await load();
      setMessage(`${user.name} ${user.is_active ? "deactivated" : "activated"}.`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not update user");
    }
  }

  if (loading) return <Shell role="super_admin"><p className="py-16 text-center text-sm text-muted">Loading operations data…</p></Shell>;

  return <Shell role="super_admin">
    <PageTitle
      eyebrow="Operations"
      title="Design workflow overview"
      description="Monitor requests, team capacity, and account access."
      action={<div className="flex flex-wrap gap-2">
        <Link className="button-secondary" href="/admin/inbox">Open inbox</Link>
        <Link className="button-secondary" href="/admin/designs">Design library</Link>
        <button className="button" onClick={() => setShowCreateUser(value => !value)}>{showCreateUser ? "Close form" : "＋ Add team member"}</button>
      </div>}
    />
    {error && <p role="alert" className="mb-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
    {stats && <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Total requests" value={stats.total_requests} icon="▤" />
      <StatCard label="In progress" value={stats.in_progress} icon="◷" />
      <StatCard label="Awaiting review" value={stats.awaiting_review} icon="◉" />
      <StatCard label="Completed" value={stats.completed} icon="✓" />
      <StatCard label="Reused from library" value={stats.reused_count} note={`${stats.saved_percent}% of requests`} icon="✳" />
    </div>}
    {showCreateUser && <div className="mb-5"><Section title="Create a team account">
      <form className="grid gap-3 md:grid-cols-4" onSubmit={createUser}>
        <input className="field" placeholder="Full name" required minLength={2} value={newUser.name} onChange={event => setNewUser({ ...newUser, name: event.target.value })} />
        <input className="field" type="email" placeholder="Work email" required value={newUser.email} onChange={event => setNewUser({ ...newUser, email: event.target.value })} />
        <input className="field" type="password" minLength={6} placeholder="Temporary password" required value={newUser.password} onChange={event => setNewUser({ ...newUser, password: event.target.value })} />
        <div className="flex gap-2"><select className="field" value={newUser.role} onChange={event => setNewUser({ ...newUser, role: event.target.value })}><option value="designer">Designer</option><option value="marketing">Marketing</option></select><button className="button" disabled={busy}>{busy ? "Creating…" : "Create"}</button></div>
      </form>
    </Section></div>}
    <div id="team" className="section-anchor mb-5">
      <Section title="Designer workload">
        {workload.length ? <DataTable headers={["Designer", "Open", "Changes requested", "Completed"]}>
          {workload.map(item => <Row key={item.designer_id}>
            <td className="font-semibold">{item.designer_name}{!item.is_active && <span className="ml-2 text-xs text-rose-600">Inactive</span>}</td>
            <td>{item.open_tasks}</td><td>{item.changes_requested}</td><td>{item.completed_tasks}</td>
          </Row>)}
        </DataTable> : <EmptyState title="No designers found" text="Add a designer account to see workload here." />}
      </Section>
    </div>
    <div id="requests" className="section-anchor mb-5">
      <Section title="All requests" action={<span className="text-xs text-muted">{requests.length} total</span>}>
        {requests.length ? <DataTable headers={["Request", "Creator", "Designer", "Deadline", "Status", ""]}>
          {requests.map(request => <Row key={request.id}>
            <td><p className="font-semibold">{request.title}</p><p className="mt-1 text-xs text-muted">{request.customer_name} · {request.product_type}</p></td>
            <td>{request.creator_name}</td><td>{request.assigned_designer_name || "—"}</td><td>{request.deadline}</td>
            <td><StatusBadge status={request.status} /></td>
            <td><Link className="font-semibold text-forest" href={`/admin/requests/${request.id}`}>Details →</Link></td>
          </Row>)}
        </DataTable> : <EmptyState title="No requests yet" text="Customer requests will appear here." />}
      </Section>
    </div>
    <div id="access" className="section-anchor">
      <Section title="User access">
        <DataTable headers={["Name", "Email", "Role", "State", "Action"]}>
          {users.map(user => <Row key={user.id}>
            <td className="font-semibold">{user.name}</td><td>{user.email}</td><td>{user.role}</td>
            <td>{user.is_active ? "Active" : "Inactive"}</td>
            <td>{user.role !== "super_admin" && <button className="text-xs font-bold text-forest" onClick={() => toggleUser(user)}>{user.is_active ? "Deactivate" : "Activate"}</button>}</td>
          </Row>)}
        </DataTable>
      </Section>
    </div>
    {toast}
  </Shell>;
}

export default function AdminPage() {
  return <RoleGuard role="super_admin">{() => <AdminHome />}</RoleGuard>;
}
