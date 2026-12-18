"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, Design, mediaUrl, SupportTicket, TaskMessage, TimelineItem, User } from "@/lib/api";
import { EmptyState, PageTitle, Section, StatusBadge, Timeline, useToast } from "@/components/ui";

export function DesignGallery({ endpoint, heading, description }: { endpoint: string; heading: string; description: string }) {
  const [designs, setDesigns] = useState<Design[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast, setMessage } = useToast();
  useEffect(() => {
    api<Design[]>(endpoint).then(setDesigns).catch(error => setMessage(error.message)).finally(() => setLoading(false));
  }, [endpoint, setMessage]);

  return <>
    <PageTitle eyebrow="Design studio" title={heading} description={description} />
    <Section title={loading ? "Loading designs…" : `${designs.length} ${designs.length === 1 ? "design" : "designs"}`}>
      {designs.length ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {designs.map(design => <article key={design.id} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition duration-200 hover:-translate-y-1 hover:shadow-card">
          <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-emerald-100 via-amber-50 to-slate-100">
            {mediaUrl(design.image_url) && <img src={mediaUrl(design.image_url) || ""} alt={`${design.title} product`} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
            {design.status && <div className="absolute right-3 top-3"><StatusBadge status={design.status} /></div>}
          </div>
          <div className="p-4">
            <h2 className="font-bold">{design.title}</h2>
            <p className="mt-1 text-xs capitalize text-muted">{design.product_type} · {design.fabric}{design.gsm ? ` · ${design.gsm} GSM` : ""}</p>
            <p className="mt-3 text-sm text-slate-600">{design.colors} · {design.pattern_style}</p>
            <p className="mt-2 line-clamp-3 text-xs leading-5 text-muted">{design.description}</p>
          </div>
        </article>)}
      </div> : !loading && <EmptyState title="No designs to show yet" text="Designs will appear here as they become available in the workflow." />}
    </Section>
    {toast}
  </>;
}

export function ProfilePage({ role }: { role: "marketing" | "designer" }) {
  const [profile, setProfile] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, setMessage } = useToast();

  useEffect(() => {
    api<User>("/auth/me").then(user => {
      setProfile(user);
      setName(user.name);
      setEmail(user.email);
    }).catch(error => setMessage(error.message));
  }, [setMessage]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const updated = await api<User>("/profile", {
        method: "PUT", body: JSON.stringify({ name, email }),
      });
      setProfile(updated);
      setName(updated.name);
      setEmail(updated.email);
      localStorage.setItem("textileflow_user", JSON.stringify(updated));
      setMessage("Profile updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update your profile");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageTitle eyebrow="Account" title="My profile" description="Manage the name and email address associated with your account." />
    <Section title="Personal information">
      {profile ? <form className="max-w-xl space-y-4" onSubmit={save}>
        <div><label className="label" htmlFor="profile-name">Full name</label><input id="profile-name" className="field" required minLength={2} maxLength={120} value={name} onChange={event => setName(event.target.value)} /></div>
        <div><label className="label" htmlFor="profile-email">Email address</label><input id="profile-email" className="field" type="email" required value={email} onChange={event => setEmail(event.target.value)} /></div>
        <div><p className="label">Workspace role</p><p className="text-sm text-slate-700">{role === "marketing" ? "Marketing & Sales" : "Designer"}</p></div>
        <div className="flex justify-end"><button className="button" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button></div>
      </form> : <p className="py-6 text-sm text-muted">Loading profile…</p>}
    </Section>
    {toast}
  </>;
}

const progressStages = ["assigned", "in_progress", "submitted", "in_review", "completed"];
const progressLabels = ["Assigned", "In progress", "Submitted", "Review", "Completed"];

export function TaskProgress({
  requestId, role, initialStatus,
}: {
  requestId: number; role: "marketing" | "designer" | "super_admin"; initialStatus: string;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState("");
  const endpoint = role === "designer" ? `/tasks/${requestId}` :
    role === "marketing" ? `/requests/${requestId}` : `/admin/requests/${requestId}`;

  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const detail = await api<{ status: string }>(endpoint);
        if (active) { setStatus(detail.status); setError(""); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not refresh task progress");
      } finally {
        loading = false;
      }
    }
    setStatus(initialStatus);
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 5000);
    return () => { active = false; window.clearInterval(interval); };
  }, [endpoint, initialStatus]);

  const activeStage = status === "closed_reused" ? progressStages.length - 1 :
    status === "changes_requested" ? 1 :
      Math.max(0, progressStages.indexOf(status));
  const progress = status === "completed" || status === "closed_reused"
    ? 100 : activeStage / (progressStages.length - 1) * 100;
  const statusLabel = status === "changes_requested" ? "Changes requested — revision needed" :
    status === "closed_reused" ? "Completed with an existing design" : status.replaceAll("_", " ");

  return <Section title="Task progress" action={<span className="text-xs text-muted">Live updates</span>}>
    {error && <p className="mb-3 text-xs text-rose-700">{error}</p>}
    <div role="img" aria-label={`Task progress: ${statusLabel}`} className="relative px-2 pt-2">
      <div className="absolute left-[8%] right-[8%] top-[15px] h-1 rounded-full bg-slate-100" />
      <div className="absolute left-[8%] top-[15px] h-1 rounded-full bg-forest transition-all duration-700 ease-out motion-reduce:transition-none"
        style={{ width: `calc(${progress * 0.84}% )` }} />
      <ol className="relative grid grid-cols-5">
        {progressLabels.map((label, index) => {
          const reached = index <= activeStage;
          const current = index === activeStage;
          return <li key={label} className="flex flex-col items-center text-center">
            <span className={`z-10 h-4 w-4 rounded-full border-2 transition-all duration-500 motion-reduce:transition-none ${reached ? "border-forest bg-forest" : "border-slate-300 bg-white"} ${current && status !== "completed" && status !== "closed_reused" ? "animate-pulse motion-reduce:animate-none" : ""}`} />
            <span className={`mt-2 text-[10px] sm:text-xs ${current ? "font-bold text-forest" : reached ? "font-medium text-slate-600" : "text-muted"}`}>{label}</span>
          </li>;
        })}
      </ol>
    </div>
    <p className="mt-4 text-sm font-semibold capitalize text-forest">Current stage: {statusLabel}</p>
  </Section>;
}

export function HelpDesk({ adminInbox = false }: { adminInbox?: boolean }) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [message, setMessageText] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const { toast, setMessage } = useToast();
  const endpoint = adminInbox ? "/admin/support" : "/support";

  async function loadTickets() {
    setTickets(await api<SupportTicket[]>(endpoint));
  }
  useEffect(() => {
    loadTickets().catch(error => setMessage(error.message)).finally(() => setLoading(false));
  }, [endpoint]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/support", { method: "POST", body: JSON.stringify({ message }) });
      setMessageText("");
      await loadTickets();
      setMessage("Your help request was sent to the super admin.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send your help request");
    } finally {
      setBusy(false);
    }
  }

  async function resolve(ticket: SupportTicket) {
    try {
      const updated = await api<SupportTicket>(`/admin/support/${ticket.id}`, {
        method: "PATCH", body: JSON.stringify({ status: ticket.status === "open" ? "resolved" : "open" }),
      });
      setTickets(current => current.map(item => item.id === updated.id ? updated : item));
      setMessage(`Request marked ${updated.status}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update support request");
    }
  }

  return <>
    <PageTitle eyebrow={adminInbox ? "Support inbox" : "Help & support"} title={adminInbox ? "Help desk inbox" : "How can we help?"}
      description={adminInbox ? "Messages submitted by the marketing and design teams." : "Send a message to the super admin and track your requests here."} />
    {!adminInbox && <Section title="Raise a help request">
      <form className="space-y-4" onSubmit={submit}>
        <div><label className="label" htmlFor="support-message">Message</label><textarea id="support-message" className="field min-h-32" required minLength={5} maxLength={5000} value={message} onChange={event => setMessageText(event.target.value)} placeholder="Tell the super admin what you need help with…" /></div>
        <div className="flex justify-end"><button className="button" disabled={busy}>{busy ? "Sending…" : "Send request"}</button></div>
      </form>
    </Section>}
    <div className="mt-5">
      <Section title={adminInbox ? "Team requests" : "Your requests"}>
        {loading ? <p className="py-8 text-center text-sm text-muted">Loading help requests…</p> : tickets.length ? <div className="space-y-3">
          {tickets.map(ticket => <article key={ticket.id} className="rounded-2xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>{adminInbox && <p className="mb-1 text-xs font-semibold text-forest">{ticket.user_name} · {ticket.user_role} · {ticket.user_email}</p>}<p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{ticket.message}</p><p className="mt-2 text-xs text-muted">Sent {new Date(ticket.created_at).toLocaleString()}</p></div>
              <div className="flex items-center gap-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${ticket.status === "open" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{ticket.status}</span>
                {adminInbox && <button className="text-xs font-semibold text-forest underline" onClick={() => resolve(ticket)}>{ticket.status === "open" ? "Mark resolved" : "Reopen"}</button>}
              </div>
            </div>
          </article>)}
        </div> : <EmptyState title={adminInbox ? "Inbox is clear" : "No requests yet"} text={adminInbox ? "New team messages will appear here." : "Messages you send to the super admin will appear here."} />}
      </Section>
    </div>
    {toast}
  </>;
}

type AdminChatRecipient = { id: number; name: string; role: "marketing" | "designer" };

export function TaskChat({
  requestId, userId, closed = false, adminRecipients = [],
}: {
  requestId: number; userId: number; closed?: boolean; adminRecipients?: AdminChatRecipient[];
}) {
  const [messages, setMessages] = useState<TaskMessage[]>([]);
  const [message, setMessage] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [conversationClosed, setConversationClosed] = useState(closed);

  useEffect(() => {
    setConversationClosed(closed);
  }, [closed, requestId]);

  useEffect(() => {
    if (adminRecipients.length) {
      setRecipientId(current => adminRecipients.some(item => String(item.id) === current)
        ? current : String(adminRecipients[0].id));
    }
  }, [adminRecipients, requestId]);

  useEffect(() => {
    let active = true;
    let loadingMessages = false;
    setMessages([]);
    setLoading(true);
    async function refresh() {
      if (loadingMessages) return;
      loadingMessages = true;
      try {
        const [result, timeline] = await Promise.all([
          api<TaskMessage[]>(`/requests/${requestId}/messages`),
          api<TimelineItem[]>(`/requests/${requestId}/timeline`),
        ]);
        if (active) {
          setMessages(current => {
            const byId = new Map(current.map(item => [item.id, item]));
            result.forEach(item => byId.set(item.id, item));
            return [...byId.values()].sort((left, right) => left.id - right.id);
          });
          if (timeline.some(item => item.action === "status_changed" && /→\s*completed/.test(item.details))) {
            setConversationClosed(true);
          }
          setError("");
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load task messages");
      } finally {
        loadingMessages = false;
        if (active) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 4000);
    return () => { active = false; window.clearInterval(interval); };
  }, [requestId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const content = message.trim();
    if (!content) return;
    setSending(true);
    setError("");
    try {
      const sent = await api<TaskMessage>(`/requests/${requestId}/messages`, {
        method: "POST", body: JSON.stringify({
          message: content,
          ...(adminRecipients.length ? { recipient_id: Number(recipientId) } : {}),
        }),
      });
      setMessages(current => {
        const byId = new Map(current.map(item => [item.id, item]));
        byId.set(sent.id, sent);
        return [...byId.values()].sort((left, right) => left.id - right.id);
      });
      setMessage("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send message");
    } finally {
      setSending(false);
    }
  }

  return <Section title="Task conversation">
    <div className="flex h-[480px] max-h-[70vh] min-h-[360px] flex-col">
    <p className="text-xs text-muted">{adminRecipients.length
      ? "Send a private, task-scoped message to the sales owner or assigned designer."
      : "Sales and design team messages are shared within this task. Admin messages are private to their selected recipient."}</p>
    <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-3" aria-live="polite">
      {loading ? <p className="py-5 text-center text-sm text-muted">Loading conversation…</p> : messages.length ? messages.map(item => {
        const ownMessage = item.sender_id === userId;
        const label = ownMessage && item.recipient_name ? `You → ${item.recipient_name}` : ownMessage ? "You" : item.sender_name;
        return <div key={item.id} className={`flex ${ownMessage ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${ownMessage ? "bg-forest text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
            <p className={`text-[11px] font-bold ${ownMessage ? "text-emerald-100" : "text-forest"}`}>{label}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-5">{item.message}</p>
            <p className={`mt-1 text-[10px] ${ownMessage ? "text-emerald-100/80" : "text-muted"}`}>{new Date(item.created_at).toLocaleString()}</p>
          </div>
        </div>;
      }) : <p className="py-5 text-center text-sm text-muted">No messages yet. Start the task conversation here.</p>}
    </div>
    {error && <p className="mt-2 text-xs text-rose-700">{error}</p>}
    {conversationClosed ? <p className="mt-3 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600">This conversation is closed because the task is complete. Messages remain available to view.</p> : <form className="mt-3 space-y-2" onSubmit={send}>
      {adminRecipients.length > 0 && <div>
        <label className="label" htmlFor={`task-recipient-${requestId}`}>Send privately to</label>
        <select id={`task-recipient-${requestId}`} className="field" required value={recipientId} onChange={event => setRecipientId(event.target.value)}>
          {adminRecipients.map(item => <option key={item.id} value={item.id}>{item.name} · {item.role === "marketing" ? "Sales owner" : "Designer"}</option>)}
        </select>
      </div>}
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor={`task-message-${requestId}`}>Message the task participant</label>
        <textarea id={`task-message-${requestId}`} className="field min-h-12" required maxLength={5000} value={message} onChange={event => setMessage(event.target.value)} placeholder="Write a message…" />
        <button className="button shrink-0" disabled={sending || !message.trim() || Boolean(adminRecipients.length && !recipientId)}>{sending ? "Sending…" : "Send"}</button>
      </div>
    </form>}
    </div>
  </Section>;
}

export function TaskTimeline({ requestId, role }: { requestId: number; role: "marketing" | "designer" | "super_admin" }) {
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let loadingTimeline = false;
    async function refresh() {
      if (loadingTimeline) return;
      loadingTimeline = true;
      try {
        const result = await api<TimelineItem[]>(`/requests/${requestId}/timeline`);
        if (active) { setItems(result); setError(""); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load task activity");
      } finally {
        loadingTimeline = false;
        if (active) setLoading(false);
      }
    }
    setItems([]);
    setLoading(true);
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 5000);
    return () => { active = false; window.clearInterval(interval); };
  }, [requestId, role]);

  return <Section title="Task timeline" action={<span className="text-xs text-muted">Live updates</span>}>
    {error && <p className="mb-3 text-xs text-rose-700">{error}</p>}
    {loading ? <p className="py-5 text-sm text-muted">Loading task activity…</p> : <div aria-live="polite"><Timeline items={items} /></div>}
  </Section>;
}
