"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, DesignerTaskDetail, mediaUrl } from "@/lib/api";
import { PageTitle, PriorityBadge, RoleGuard, Section, Shell, StatusBadge, useToast } from "@/components/ui";
import { TaskChat, TaskProgress, TaskTimeline } from "@/components/workspace";

type AssistantMessage = { role: "designer" | "assistant"; text: string };
type DraftResult = { draft: string; questions: string[]; assistant_mode: "ai" | "guided"; notice: string };

function DesignerTaskPage({ userId }: { userId: number }) {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<DesignerTaskDetail | null>(null);
  const [message, setMessageText] = useState("");
  const [designNotes, setDesignNotes] = useState("");
  const [draftAnswers, setDraftAnswers] = useState<string[]>([]);
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantAnswer, setAssistantAnswer] = useState("");
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([]);
  const [assistantNotice, setAssistantNotice] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [fileUrl, setFileUrl] = useState("");
  const [imageData, setImageData] = useState("");
  const [imageType, setImageType] = useState("");
  const [imagePreview, setImagePreview] = useState("");
  const [validation, setValidation] = useState<{ status: string; missing_items: string[]; questions: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, setMessage } = useToast();
  async function load() { setDetail(await api<DesignerTaskDetail>(`/tasks/${params.id}`)); }
  useEffect(() => { load().catch(error => setMessage(error.message)); }, [params.id]);
  async function generateDraft(notes: string, answers: string[]) {
    setDraftBusy(true);
    setAssistantNotice("");
    setValidation(null);
    try {
      const result = await api<DraftResult>(`/tasks/${params.id}/draft`, {
        method: "POST", body: JSON.stringify({ message: notes, answers }),
      });
      setAssistantNotice(result.notice);
      setAssistantQuestion(result.questions[0] || "");
      if (result.questions[0]) {
        setAssistantMessages(current => [...current, { role: "assistant", text: result.questions[0] }]);
      }
      if (result.draft) {
        setMessageText(result.draft);
        setDraftReady(true);
        if (!result.questions.length) {
          setAssistantMessages(current => [...current, { role: "assistant", text: "Your draft is ready. Review and edit it before submitting." }]);
        }
      } else if (!result.questions.length) {
        setMessage("The assistant did not return a draft or a question. Please try again.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not draft the submission");
    } finally {
      setDraftBusy(false);
    }
  }
  async function startDraft(event: FormEvent) {
    event.preventDefault();
    const notes = designNotes.trim() || message.trim();
    if (!notes) return;
    setDesignNotes(notes);
    setDraftAnswers([]);
    setAssistantQuestion("");
    setAssistantMessages([{ role: "designer", text: notes }]);
    await generateDraft(notes, []);
  }
  async function answerAssistant(event: FormEvent) {
    event.preventDefault();
    const answer = assistantAnswer.trim();
    if (!answer) return;
    const answers = [...draftAnswers, answer];
    setDraftAnswers(answers);
    setAssistantMessages(current => [...current, { role: "designer", text: answer }]);
    setAssistantAnswer("");
    await generateDraft(designNotes, answers);
  }
  async function start() {
    setBusy(true);
    try { await api(`/tasks/${params.id}/start`, { method: "POST" }); setMessage("Work started."); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not start task"); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (message.trim().split(/\s+/).filter(Boolean).length < 12 && !draftReady) {
      const notes = message.trim();
      setDesignNotes(notes);
      setDraftAnswers([]);
      setAssistantQuestion("");
      setAssistantMessages([{ role: "designer", text: notes }]);
      await generateDraft(notes, []);
      return;
    }
    setBusy(true); setValidation(null);
    try {
      const result = await api<{ validation: { status: string; missing_items: string[]; questions: string[] } }>(`/tasks/${params.id}/submit`, {
        method: "POST", body: JSON.stringify({
          message, file_url: fileUrl || null,
          image_data: imageData || null, image_type: imageType || null,
        }),
      });
      setValidation(result.validation);
      if (result.validation.status === "pass") { setMessage("Submission passed validation and is with marketing."); setMessageText(""); }
      else setMessage("Submission needs more detail. Update your message and try again.");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Submission failed"); }
    finally { setBusy(false); }
  }
  function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const image = event.target.files?.[0];
    if (!image) {
      setImageData(""); setImageType(""); setImagePreview("");
      return;
    }
    setImageData(""); setImageType(""); setImagePreview("");
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(image.type)) {
      setMessage("Choose a JPEG, PNG, WebP, or GIF image.");
      event.target.value = "";
      return;
    }
    if (image.size > 5 * 1024 * 1024) {
      setMessage("Product images must be no larger than 5 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setMessage("Could not read the selected image.");
        return;
      }
      setImageData(reader.result.split(",")[1] || "");
      setImageType(image.type);
      setImagePreview(reader.result);
    };
    reader.onerror = () => setMessage("Could not read the selected image.");
    reader.readAsDataURL(image);
  }
  if (!detail) return <div className="py-16 text-center text-sm text-muted">Loading task…</div>;
  const canStart = ["assigned", "changes_requested"].includes(detail.status);
  const canSubmit = detail.status === "in_progress";
  const latestComment = detail.review_comments?.find(comment => comment.action === "change_requested");
  return <Shell role="designer">
    <PageTitle eyebrow={<Link href="/designer" className="hover:underline">My tasks</Link>} title={detail.title} description={`${detail.product_type} · ${detail.fabric}${detail.gsm ? ` · ${detail.gsm} GSM` : ""} · Due ${detail.deadline}`} action={<div className="flex flex-wrap items-center gap-2"><PriorityBadge priority={detail.priority} daysUntilDeadline={detail.days_until_deadline} /><StatusBadge status={detail.status} /></div>} />
    <div className="mb-5"><TaskProgress requestId={detail.id} role="designer" initialStatus={detail.status} /></div>
    {detail.status === "changes_requested" && latestComment && <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-5"><p className="text-xs font-bold uppercase tracking-wider text-rose-800">Marketing requested changes · {latestComment.reviewer_name}</p><p className="mt-2 text-sm leading-6 text-rose-900">{latestComment.comment}</p></div>}
    {validation?.status === "fail" && <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-5"><h2 className="font-bold text-rose-900">Validation failed — update your submission</h2><p className="mt-1 text-sm text-rose-800">Your attempt was saved, but it has not been sent to marketing.</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><div><p className="text-xs font-bold uppercase text-rose-800">Missing items</p><ul className="mt-2 list-inside list-disc space-y-1 text-sm text-rose-900">{validation.missing_items.map((item, index) => <li key={index}>{item}</li>)}</ul></div><div><p className="text-xs font-bold uppercase text-rose-800">AI questions</p><ul className="mt-2 list-inside list-disc space-y-1 text-sm text-rose-900">{validation.questions.map((item, index) => <li key={index}>{item}</li>)}</ul></div></div></div>}
    {detail.assigned_designer_id && <div className="mb-5"><TaskChat requestId={detail.id} userId={userId} closed={detail.status === "completed"} /></div>}
    <div className="grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
      <div className="space-y-5">
        <Section title="Product specifications">
          <div className="grid gap-4 sm:grid-cols-2">{[
            ["Fabric", detail.fabric], ["GSM", detail.gsm || "Not specified"], ["Colors", detail.colors],
            ["Pattern / style", detail.pattern_style], ["Deadline", detail.deadline],
          ].map(([label, value]) => <div key={label}><p className="label">{label}</p><p className="text-sm font-medium">{value}</p></div>)}</div>
          <p className="mt-4 border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600">{detail.description}</p>
        </Section>
        {canStart && <button className="button w-full" onClick={start} disabled={busy}>{busy ? "Starting…" : detail.status === "changes_requested" ? "Start revision" : "Start work"}</button>}
        {canSubmit && <Section title="Submit your design">
          <p className="mb-4 text-sm text-muted">Share even a short design idea. The writing assistant can ask a follow-up, then prepare an editable professional draft using the product specifications.</p>
          <div className="mb-5 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
            <p className="text-sm font-bold text-forest">Interactive writing assistant</p>
            <form className="mt-3 space-y-3" onSubmit={startDraft}>
              <textarea className="field min-h-20" required value={designNotes} onChange={event => { setDesignNotes(event.target.value); setDraftReady(false); }} placeholder="Describe your design idea in your own words…" />
              <div className="flex justify-end"><button type="submit" className="button-secondary" disabled={draftBusy}>{draftBusy ? "Thinking…" : "Ask AI to draft"}</button></div>
            </form>
            {assistantNotice && <p className="mt-3 text-xs text-amber-800">{assistantNotice}</p>}
            {assistantMessages.length > 0 && <div className="mt-4 space-y-2 border-t border-emerald-100 pt-4">
              {assistantMessages.map((entry, index) => <p key={`${entry.role}-${index}`} className={`max-w-[90%] rounded-xl px-3 py-2 text-sm ${entry.role === "assistant" ? "bg-white text-slate-700" : "ml-auto bg-forest text-white"}`}>{entry.text}</p>)}
            </div>}
            {assistantQuestion && <form className="mt-3 space-y-3" onSubmit={answerAssistant}>
              <label className="label" htmlFor="assistant-answer">Your answer</label>
              <textarea id="assistant-answer" className="field min-h-20" required minLength={2} value={assistantAnswer} onChange={event => setAssistantAnswer(event.target.value)} placeholder="Add the details the assistant asked about…" />
              <div className="flex justify-end"><button className="button" disabled={draftBusy}>{draftBusy ? "Refining…" : "Answer & refine draft"}</button></div>
            </form>}
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div><label className="label">Final design summary (editable)</label><textarea className="field min-h-40" required minLength={2} value={message} onChange={event => { setMessageText(event.target.value); setDraftReady(false); }} placeholder="Add your design summary, or use the assistant above to draft it." /></div>
            <div><label className="label">Design file URL (optional)</label><input className="field" type="url" value={fileUrl} onChange={event => setFileUrl(event.target.value)} placeholder="https://…" /></div>
            <div><label className="label" htmlFor="product-image">Product image (optional, max 5 MB)</label><input id="product-image" className="field" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={selectImage} />{imagePreview && <img src={imagePreview} alt="Selected product preview" className="mt-3 max-h-56 rounded-xl object-cover" />}</div>
            <div className="flex justify-end"><button className="button" disabled={busy || draftBusy || Boolean(assistantQuestion)}>{busy ? "Validating…" : draftBusy ? "Drafting…" : message.trim().split(/\s+/).filter(Boolean).length < 12 && !draftReady ? "Ask AI & refine" : "Validate & submit"}</button></div>
          </form>
        </Section>}
        {detail.submissions?.length > 0 && <Section title="Submission history">{detail.submissions.map(item => <article key={item.id} className="mb-4 rounded-xl border border-slate-100 p-4 last:mb-0"><div className="flex justify-between gap-3"><p className="text-sm font-bold">Revision {item.revision_number + 1}</p><span className={`text-xs font-bold ${item.ai_validation_status === "pass" ? "text-emerald-700" : "text-rose-700"}`}>AI {item.ai_validation_status}</span></div><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{item.message}</p>{mediaUrl(item.image_url) && <img src={mediaUrl(item.image_url) || ""} alt={`${detail.title} product`} className="mt-3 max-h-64 rounded-xl object-cover" />}{item.file_url && <a className="mt-2 inline-block text-xs font-semibold text-forest underline" href={item.file_url} target="_blank" rel="noreferrer">Open file ↗</a>}</article>)}</Section>}
      </div>
      <div className="space-y-5">
        <Section title="AI requirements checklist">{detail.checklist?.length ? <ul className="space-y-3">{detail.checklist.map((item, index) => <li key={index} className="flex gap-2 text-sm"><span className="font-bold text-forest">✓</span><span>{item}</span></li>)}</ul> : <p className="text-sm text-muted">Checklist is available while you work on the task.</p>}</Section>
        <Section title="Clarifications to consider">{detail.ambiguities?.length ? <ul className="space-y-3">{detail.ambiguities.map((item, index) => <li key={index} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{item}</li>)}</ul> : <p className="text-sm text-muted">No ambiguities identified in the brief.</p>}</Section>
      </div>
    </div>
    <div className="mt-5"><TaskTimeline requestId={detail.id} role="designer" /></div>
    {toast}
  </Shell>;
}

export default function DesignerTaskRoute() {
  return <RoleGuard role="designer">{user => <DesignerTaskPage userId={user.id} />}</RoleGuard>;
}
