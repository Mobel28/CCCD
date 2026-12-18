"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, mediaUrl, RequestDetail, User } from "@/lib/api";
import { PageTitle, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";
import { TaskChat, TaskProgress, TaskTimeline } from "@/components/workspace";

function AdminRequestPage({ userId }: { userId: number }) {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [designers, setDesigners] = useState<User[]>([]);
  const [designerId, setDesignerId] = useState("");
  const { toast, setMessage } = useToast();
  async function load() {
    const [request, users] = await Promise.all([
      api<RequestDetail>(`/admin/requests/${params.id}`), api<User[]>("/admin/users"),
    ]);
    setDetail(request); setDesigners(users.filter(user => user.role === "designer" && user.is_active));
    setDesignerId(String(request.assigned_designer_id || ""));
  }
  useEffect(() => { load().catch(error => setMessage(error.message)); }, [params.id]);
  async function reassign() {
    try {
      await api(`/admin/requests/${params.id}/reassign`, { method: "POST", body: JSON.stringify({ designer_id: Number(designerId) }) });
      await load(); setMessage("Request reassigned.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Reassignment failed"); }
  }
  if (!detail) return <div className="py-16 text-center text-sm text-muted">Loading request…</div>;
  return <Shell role="super_admin">
    <PageTitle eyebrow={<Link href="/admin" className="hover:underline">All requests</Link>} title={detail.title} description={`${detail.customer_name} · created by ${detail.creator_name}`} action={<StatusBadge status={detail.status} />} />
    <div className="mb-5"><TaskProgress requestId={detail.id} role="super_admin" initialStatus={detail.status} /></div>
    <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
      <div className="space-y-5"><Section title="Request details"><div className="grid gap-4 sm:grid-cols-2">{[["Product", detail.product_type], ["Fabric", detail.fabric], ["GSM", detail.gsm || "Not specified"], ["Colors", detail.colors], ["Pattern", detail.pattern_style], ["Quantity", detail.quantity], ["Deadline", detail.deadline], ["Revisions", detail.revision_count]].map(([label, value]) => <div key={label}><p className="label">{label}</p><p className="text-sm font-semibold">{value}</p></div>)}</div><p className="mt-4 border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600">{detail.description}</p></Section>
        {detail.submissions?.map(submission => <Section key={submission.id} title={`Submission · revision ${submission.revision_number + 1}`}><p className="text-sm leading-6">{submission.message}</p>{mediaUrl(submission.image_url) && <img src={mediaUrl(submission.image_url) || ""} alt={`${detail.title} product`} className="mt-3 max-h-80 rounded-xl object-cover" />}{submission.file_url && <a className="mt-3 inline-block text-sm font-semibold text-forest underline" href={submission.file_url} target="_blank" rel="noreferrer">Open design file ↗</a>}</Section>)}
      </div>
      <div className="space-y-5">
        <Section title="Assignment"><p className="mb-3 text-sm text-muted">Current designer: <b className="text-ink">{detail.assigned_designer_name || "Unassigned"}</b></p><div className="flex gap-2"><select className="field" value={designerId} onChange={event => setDesignerId(event.target.value)}><option value="">Choose designer</option>{designers.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select><button className="button" disabled={!designerId} onClick={reassign}>Reassign</button></div></Section>
        {detail.assigned_designer_id && <TaskChat
          requestId={detail.id}
          userId={userId}
          closed={detail.status === "completed"}
          adminRecipients={[
            { id: detail.created_by, name: detail.creator_name, role: "marketing" },
            ...(detail.assigned_designer_id && detail.assigned_designer_name
              ? [{ id: detail.assigned_designer_id, name: detail.assigned_designer_name, role: "designer" as const }]
              : []),
          ]}
        />}
      </div>
    </div>
    <div className="mt-5"><TaskTimeline requestId={detail.id} role="super_admin" /></div>{toast}
  </Shell>;
}

export default function AdminRequestRoute() {
  return <RoleGuard role="super_admin">{user => <AdminRequestPage userId={user.id} />}</RoleGuard>;
}
