"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { EmptyState, PageTitle, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";
import { HelpDesk } from "@/components/workspace";

type Conversation = {
  request_id: number; task_name: string; task_status: string;
  designer_name: string; sales_name: string; message_count: number;
  last_message: string; last_sender_name: string; last_message_at: string;
};

function AdminInbox() {
  const [tab, setTab] = useState<"tasks" | "help">("tasks");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast, setMessage } = useToast();

  useEffect(() => {
    const openHelpTab = () => setTab("help");
    if (new URLSearchParams(window.location.search).get("tab") === "help") openHelpTab();
    window.addEventListener("textileflow:open-help-inbox", openHelpTab);
    api<Conversation[]>("/admin/inbox")
      .then(setConversations)
      .catch(error => setMessage(error.message))
      .finally(() => setLoading(false));
    return () => window.removeEventListener("textileflow:open-help-inbox", openHelpTab);
  }, []);

  return <>
    <PageTitle eyebrow="Administration" title="Inbox" description="Task conversations and help-desk requests from your team." />
    <div className="mb-5 flex gap-2" role="tablist" aria-label="Inbox type">
      <button role="tab" aria-selected={tab === "tasks"} className={tab === "tasks" ? "button" : "button-secondary"} onClick={() => setTab("tasks")}>Task conversations</button>
      <button role="tab" aria-selected={tab === "help"} className={tab === "help" ? "button" : "button-secondary"} onClick={() => setTab("help")}>Help desk</button>
    </div>
    {tab === "tasks" ? <Section title={loading ? "Loading conversations…" : `${conversations.length} task conversations`}>
      {conversations.length ? <div className="space-y-3">
        {conversations.map(item => <Link key={item.request_id} href={`/admin/inbox/${item.request_id}`} className="block rounded-2xl border border-slate-200 p-4 transition hover:border-forest/30 hover:bg-slate-50">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">{item.task_name}</h2><StatusBadge status={item.task_status} /></div>
              <p className="mt-1 text-xs text-muted">{item.sales_name} · {item.designer_name} · {item.message_count} {item.message_count === 1 ? "message" : "messages"}</p>
              <p className="mt-3 truncate text-sm text-slate-600"><b>{item.last_sender_name}:</b> {item.last_message}</p>
            </div>
            <span className="text-xs text-muted">{new Date(item.last_message_at).toLocaleString()}</span>
          </div>
        </Link>)}
      </div> : !loading && <EmptyState title="No task conversations yet" text="Messages from assigned task conversations will appear here." />}
      {loading && <p className="py-8 text-center text-sm text-muted">Loading task conversations…</p>}
    </Section> : <HelpDesk adminInbox />}
    {toast}
  </>;
}

export default function AdminInboxPage() {
  return <RoleGuard role="super_admin">{() => <Shell role="super_admin"><AdminInbox /></Shell>}</RoleGuard>;
}