"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, RequestDetail, User } from "@/lib/api";
import { PageTitle, PriorityBadge, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";
import { TaskChat, TaskProgress, TaskTimeline } from "@/components/workspace";

function AdminConversation() {
  const params = useParams<{ requestId: string }>();
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const { toast, setMessage } = useToast();

  useEffect(() => {
    Promise.all([
      api<RequestDetail>(`/admin/requests/${params.requestId}`),
      api<User>("/auth/me"),
    ]).then(([request, currentUser]) => {
      setDetail(request);
      setUser(currentUser);
    }).catch(error => setMessage(error.message));
  }, [params.requestId]);

  if (!detail || !user) return <div className="py-16 text-center text-sm text-muted">Loading conversation…</div>;
  return <Shell role="super_admin">
    <PageTitle eyebrow={<Link href="/admin/inbox" className="hover:underline">Inbox</Link>} title={detail.title} description={`Sales: ${detail.creator_name} · Designer: ${detail.assigned_designer_name || "Unassigned"}`} action={<div className="flex flex-wrap items-center gap-2"><PriorityBadge priority={detail.priority} daysUntilDeadline={detail.days_until_deadline} /><StatusBadge status={detail.status} /></div>} />
    <div className="mb-5"><TaskProgress requestId={detail.id} role="super_admin" initialStatus={detail.status} /></div>
    <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
      <div className="space-y-5">
        <Section title="Product brief"><div className="grid gap-4 sm:grid-cols-2">{[["Product", detail.product_type], ["Fabric", detail.fabric], ["GSM", detail.gsm || "Not specified"], ["Colors", detail.colors], ["Pattern", detail.pattern_style], ["Quantity", detail.quantity], ["Deadline", detail.deadline]].map(([label, value]) => <div key={label}><p className="label">{label}</p><p className="text-sm font-semibold">{value}</p></div>)}</div><p className="mt-4 border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600">{detail.description}</p></Section>
        <TaskTimeline requestId={detail.id} role="super_admin" />
      </div>
      <TaskChat
        requestId={detail.id}
        userId={user.id}
        closed={detail.status === "completed"}
        adminRecipients={[
          { id: detail.created_by, name: detail.creator_name, role: "marketing" },
          ...(detail.assigned_designer_id && detail.assigned_designer_name
            ? [{ id: detail.assigned_designer_id, name: detail.assigned_designer_name, role: "designer" as const }]
            : []),
        ]}
      />
    </div>
    {toast}
  </Shell>;
}

export default function AdminConversationPage() {
  return <RoleGuard role="super_admin">{() => <AdminConversation />}</RoleGuard>;
}