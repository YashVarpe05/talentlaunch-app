"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, ExternalLink, Link2, PencilLine, Send, Unplug } from "lucide-react";

import { Button, buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Textarea } from "@/components/ui/form";
import type { LinkedInContentPost } from "@/lib/linkedin-publishing";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

export function LinkedInContentStudio({ ideas, evidence }: { ideas: string[]; evidence: string[] }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [connected, setConnected] = useState(false);
  const [posts, setPosts] = useState<LinkedInContentPost[]>([]);
  const [content, setContent] = useState(ideas[0] ?? "");
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [scheduledAt, setScheduledAt] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const remaining = 3_000 - content.length;
  const visibleEvidence = useMemo(() => [...new Set(evidence)].slice(0, 8), [evidence]);

  const refresh = useCallback(async () => {
    const response = await authenticatedFetch("/api/linkedin/posts");
    if (!response.ok) return;
    const data = await response.json();
    setConnected(data.connected === true);
    setPosts(Array.isArray(data.posts) ? data.posts : []);
  }, [authenticatedFetch]);

  useEffect(() => {
    let active = true;
    void authenticatedFetch("/api/linkedin/posts")
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!active || !data) return;
        setConnected(data.connected === true);
        setPosts(Array.isArray(data.posts) ? data.posts : []);
      });
    return () => { active = false; };
  }, [authenticatedFetch]);

  async function submit(mode: "draft" | "schedule" | "publish") {
    setBusy(mode);
    setError("");
    setMessage("");
    try {
      let response: Response;
      if (selectedPostId && mode !== "schedule") {
        response = await authenticatedFetch(`/api/linkedin/posts/${selectedPostId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: mode === "publish" ? "publish" : "update", content }),
        });
      } else {
        response = await authenticatedFetch("/api/linkedin/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, content, evidence: visibleEvidence, scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null }),
        });
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not save this post.");
      setMessage(mode === "publish" ? "Post published." : mode === "schedule" ? "Post approved and scheduled." : "Draft saved.");
      setSelectedPostId(null);
      setScheduledAt("");
      await refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not save this post.");
    } finally {
      setBusy("");
    }
  }

  async function disconnect() {
    setBusy("disconnect");
    await authenticatedFetch("/api/linkedin/disconnect", { method: "POST" });
    await refresh();
    setBusy("");
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5" aria-labelledby="linkedin-content-studio">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 id="linkedin-content-studio" className="text-sm font-semibold">Professional post copilot</h3><p className="mt-1 max-w-2xl text-xs leading-5 text-foreground/45">Turn verified work into an editable post. Nothing is published until you explicitly approve it.</p></div>
        {connected ? <Button variant="ghost" size="sm" onClick={disconnect} disabled={busy === "disconnect"}><Unplug className="h-4 w-4" />Disconnect publisher</Button> : <a href="/api/linkedin/connect" className={buttonStyles({ variant: "secondary", size: "sm" })}><Link2 className="h-4 w-4" />Connect publishing</a>}
      </div>

      {ideas.length > 0 && <div className="mt-5 flex gap-2 overflow-x-auto pb-1">{ideas.map((idea, index) => <button key={`${idea}-${index}`} type="button" onClick={() => { setContent(idea); setSelectedPostId(null); }} className="min-w-64 rounded-lg border border-white/10 p-3 text-left text-xs leading-5 text-foreground/65 hover:border-brand/35 hover:bg-brand/[0.05]">{idea}</button>)}</div>}

      <div className="mt-5">
        <Textarea value={content} onChange={(event) => setContent(event.target.value)} rows={10} maxLength={3_000} aria-label="LinkedIn post draft" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-1.5">{visibleEvidence.map((item) => <span key={item} className="rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-2 py-1 text-[10px] text-emerald-200">Evidence: {item}</span>)}</div><span className={remaining < 100 ? "text-xs text-warning" : "text-xs text-foreground/35"}>{remaining.toLocaleString()} characters left</span></div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Button variant="secondary" size="sm" onClick={() => submit("draft")} disabled={Boolean(busy) || content.trim().length < 20}><PencilLine className="h-4 w-4" />{busy === "draft" ? "Saving..." : selectedPostId ? "Update draft" : "Save draft"}</Button>
        <Button size="sm" onClick={() => submit("publish")} disabled={Boolean(busy) || !connected || content.trim().length < 20}><Send className="h-4 w-4" />{busy === "publish" ? "Publishing..." : "Approve and publish"}</Button>
        <label className="ml-auto text-xs text-foreground/45">Publish later<input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} className="field mt-1 block" min={minimumScheduleValue()} /></label>
        <Button variant="secondary" size="sm" onClick={() => submit("schedule")} disabled={Boolean(busy) || !connected || !scheduledAt || content.trim().length < 20}><CalendarClock className="h-4 w-4" />{busy === "schedule" ? "Scheduling..." : "Approve and schedule"}</Button>
      </div>
      {!connected && <p className="mt-3 text-xs text-foreground/40">Drafting works without OAuth. Connect only when you are ready to publish.</p>}
      {error && <Alert tone="danger" className="mt-4">{error}</Alert>}
      {message && <Alert tone="success" className="mt-4"><Check className="h-4 w-4" />{message}</Alert>}

      {posts.length > 0 && <div className="mt-6 border-t border-white/8 pt-4"><h4 className="text-xs font-semibold uppercase tracking-wider text-foreground/50">Recent posts</h4><div className="mt-3 space-y-2">{posts.slice(0, 6).map((post) => <article key={post.id} className="flex flex-col gap-3 rounded-lg border border-white/8 p-3 sm:flex-row sm:items-start"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-xs font-medium capitalize text-foreground/70">{post.status}</span>{post.scheduledAt && <span className="text-[10px] text-foreground/35">{new Date(post.scheduledAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>}</div><p className="mt-1 line-clamp-2 whitespace-pre-line text-xs leading-5 text-foreground/50">{post.content}</p>{post.errorMessage && <p className="mt-1 text-xs text-rose-300">{post.errorMessage}</p>}</div>{["draft", "failed"].includes(post.status) && <Button variant="ghost" size="sm" onClick={() => { setSelectedPostId(post.id); setContent(post.content); }}>Edit</Button>}{post.providerPostUrn?.startsWith("urn:li:") && <a href={`https://www.linkedin.com/feed/update/${encodeURIComponent(post.providerPostUrn)}`} target="_blank" rel="noreferrer" className={buttonStyles({ variant: "ghost", size: "sm" })}>View<ExternalLink className="h-3.5 w-3.5" /></a>}</article>)}</div></div>}
    </section>
  );
}

function minimumScheduleValue(): string {
  const date = new Date(Date.now() + 5 * 60_000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
