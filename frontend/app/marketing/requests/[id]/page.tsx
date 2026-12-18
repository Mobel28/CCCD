"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, Match, mediaUrl, RequestDetail } from "@/lib/api";
import { EmptyState, PageTitle, PriorityBadge, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";
import { TaskChat, TaskProgress, TaskTimeline } from "@/components/workspace";

function RequestPage({ userId }: { userId: number }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, setMessage } = useToast();
  async function load() { setDetail(await api<RequestDetail>(`/requests/${params.id}`)); }
  useEffect(() => { load().catch(error => setMessage(error.message)); }, [params.id]);
  async function action(path: string, body?: object) {
    setBusy(true);
    try {
      await api(`/requests/${params.id}/${path}`, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      setMessage(path === "reuse" ? "Existing design accepted." : path === "send-to-design" ? "Sent to the design team." : "Review saved.");
      await load();
      if (path === "send-to-design") router.push("/marketing");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Action failed"); }
    finally { setBusy(false); }
  }
  if (!detail) return <div className="py-16 text-center text-sm text-muted">Loading request…</div>;
  const awaiting = detail.status === "awaiting_marketing_decision";
  const review = detail.status === "in_review";
  const latest = detail.submissions?.[0];
  return <Shell role="marketing">
    <PageTitle eyebrow={<span><Link href="/marketing" className="hover:underline">Requests</Link> / {detail.id}</span>} title={detail.title} description={`${detail.customer_name} · ${detail.product_type} · ${detail.quantity.toLocaleString()} units`}
      action={<div className="flex flex-wrap items-center gap-2"><PriorityBadge priority={detail.priority} daysUntilDeadline={detail.days_until_deadline} /><StatusBadge status={detail.status} /></div>} />
    <div className="mb-5"><TaskProgress requestId={detail.id} role="marketing" initialStatus={detail.status} /></div>
    {detail.assigned_designer_id && <div className="mb-5"><TaskChat requestId={detail.id} userId={userId} closed={detail.status === "completed"} /></div>}
    {awaiting && <Section title="AI design matches">
      {detail.matches?.length ? <div className="grid gap-4 lg:grid-cols-3">{detail.matches.map((match: Match) => <article key={match.id} className="overflow-hidden rounded-2xl border border-slate-200">
        <div className="relative h-36 bg-gradient-to-br from-emerald-100 via-amber-50 to-slate-100">{mediaUrl(match.image_url) && <img src={mediaUrl(match.image_url) || ""} alt={`${match.title} product`} className="h-full w-full object-cover" />}<div className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-sm font-bold text-forest">{match.score}% match</div></div>
        <div className="p-4"><h3 className="font-bold">{match.title}</h3><p className="mt-1 text-xs text-muted">{match.fabric} · {match.gsm || "—"} GSM · {match.colors}</p><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-forest" style={{ width: `${match.score}%` }} /></div><p className="mt-3 text-sm text-slate-600">{match.reason}</p><p className="mt-2 text-xs text-muted">{match.pattern_style}</p></div>
      </article>)}</div> : <EmptyState title="No similar designs found" text="Send this brief to the design team to create something new." />}
      <div className="mt-5 flex flex-wrap justify-end gap-3">{detail.matches?.length ? <button className="button-secondary" disabled={busy} onClick={() => action("reuse")}>Existing design satisfies the customer</button> : null}<button className="button" disabled={busy} onClick={() => action("send-to-design")}>None of these fit, send to design team</button></div>
    </Section>}
    {review && latest && <div className="mb-5 grid gap-5 xl:grid-cols-2">
      <Section title="Original customer requirements">
        <div className="grid gap-3 sm:grid-cols-2">{[
          ["Fabric", detail.fabric], ["GSM", detail.gsm || "Not specified"], ["Colors", detail.colors],
          ["Pattern / style", detail.pattern_style], ["Quantity", detail.quantity.toLocaleString()], ["Deadline", detail.deadline],
        ].map(([label, value]) => <div key={label}><p className="label">{label}</p><p className="text-sm font-medium">{value}</p></div>)}</div>
        <p className="mt-4 border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600">{detail.description}</p>
      </Section>
      <Section title={`Designer submission · ${latest.designer_name}`}>
        <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{latest.message}</p>
        {mediaUrl(latest.image_url) && <img src={mediaUrl(latest.image_url) || ""} alt={`${detail.title} product`} className="mt-4 max-h-80 rounded-xl object-cover" />}
        {latest.file_url && <a className="mt-4 inline-flex text-sm font-semibold text-forest underline" href={latest.file_url} target="_blank" rel="noreferrer">Open design file ↗</a>}
      </Section>
    </div>}
    <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
      <div className="space-y-5">
        {!review && <Section title="Original requirements">
          {detail.matches?.[0] && mediaUrl(detail.matches[0].image_url) && <img src={mediaUrl(detail.matches[0].image_url) || ""} alt={`${detail.matches[0].title} product`} className="mb-4 h-48 w-full rounded-xl object-cover" />}
          <div className="grid gap-4 sm:grid-cols-2">{[
            ["Fabric", detail.fabric], ["GSM", detail.gsm || "Not specified"], ["Colors", detail.colors],
            ["Pattern / style", detail.pattern_style], ["Quantity", detail.quantity.toLocaleString()], ["Deadline", detail.deadline],
          ].map(([label, value]) => <div key={label}><p className="label">{label}</p><p className="text-sm font-medium">{value}</p></div>)}</div>
          <div className="mt-4 border-t border-slate-100 pt-4"><p className="label">Brief</p><p className="text-sm leading-6 text-slate-600">{detail.description}</p></div>
        </Section>}
        {review && latest && <Section title="Designer submission">
          <div className="mb-4 flex items-center justify-between"><p className="text-sm font-semibold">AI validation passed</p><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">Ready for review</span></div>
          <div className="mt-6 border-t border-slate-100 pt-4"><label className="label">Review comment (required for changes)</label><textarea className="field min-h-20" value={comment} onChange={event => setComment(event.target.value)} placeholder="Share specific changes for the designer…" /></div>
          <div className="mt-4 flex flex-wrap justify-end gap-3"><button className="button-secondary" disabled={busy || !comment.trim()} onClick={() => action("review", { action: "change_requested", comment })}>Request changes</button><button className="button" disabled={busy} onClick={() => action("review", { action: "approved", comment: comment || "Approved" })}>Approve & complete</button></div>
        </Section>}
        {detail.review_comments?.length > 0 && <Section title="Review history">{detail.review_comments.map((item, index) => <div key={index} className="mb-3 rounded-xl bg-amber-50 p-4 last:mb-0"><p className="text-xs font-bold uppercase text-amber-800">{item.action.replaceAll("_", " ")} · {item.reviewer_name}</p><p className="mt-2 text-sm">{item.comment}</p></div>)}</Section>}
      </div>
      <div className="space-y-5"><Section title="Assignment"><p className="text-sm text-muted">Assigned designer</p><p className="mt-1 font-semibold">{detail.assigned_designer_name || "Not assigned"}</p><p className="mt-4 text-sm text-muted">Revisions</p><p className="mt-1 font-semibold">{detail.revision_count}</p></Section></div>
    </div>{toast}
    {detail.assigned_designer_id && <div className="mt-5"><TaskTimeline requestId={detail.id} role="marketing" /></div>}
  </Shell>;
}

export default function MarketingRequestPage() {
  return <RoleGuard role="marketing">{user => <RequestPage userId={user.id} />}</RoleGuard>;
}
