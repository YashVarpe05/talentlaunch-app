"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, ExternalLink, Link2, PencilLine, Send, Unplug } from "lucide-react";

import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Input, Label, Textarea } from "@/components/ui/form";
import type { LinkedInContentPost } from "@/lib/linkedin-publishing";
import { cn } from "@/lib/cn";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

export function LinkedInContentStudio({
  ideas,
  evidence,
  identityConnected = false,
  initialConnected = false,
  onDisconnected,
}: {
  ideas: string[];
  evidence: string[];
  identityConnected?: boolean;
  initialConnected?: boolean;
  onDisconnected?: () => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [connected, setConnected] = useState(initialConnected);
  const [posts, setPosts] = useState<LinkedInContentPost[]>([]);
  const [content, setContent] = useState("");
  const [selectedIdea, setSelectedIdea] = useState<string | null>(null);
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
      setSelectedIdea(null);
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
    setError("");
    try {
      const response = await authenticatedFetch("/api/linkedin/disconnect", { method: "POST" });
      const payload = await response.json().catch(() => null) as { disconnected?: boolean } | null;
      if (!response.ok || payload?.disconnected !== true) throw new Error("Could not disconnect LinkedIn.");
      setConnected(false);
      onDisconnected?.();
      await refresh();
    } catch (disconnectError) {
      setError(disconnectError instanceof Error ? disconnectError.message : "Could not disconnect LinkedIn.");
    } finally {
      setBusy("");
    }
  }

  return (
    <Card as="section" className="p-5" aria-labelledby="linkedin-content-studio">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 id="linkedin-content-studio" className="text-sm font-semibold text-foreground">Professional post copilot</h3><p className="mt-1 max-w-2xl text-xs leading-5 text-muted">Turn evidence-backed work into an editable post. Nothing is published until you explicitly approve it.</p></div>
        <div className="flex flex-wrap gap-2">
          {!connected && <a href="/api/linkedin/connect?intent=publishing" className={buttonStyles({ variant: "secondary", size: "sm" })}><Link2 className="h-4 w-4" />Connect publishing</a>}
          {(connected || identityConnected) && <Button variant="ghost" size="sm" onClick={disconnect} disabled={busy === "disconnect"}><Unplug className="h-4 w-4" />Disconnect LinkedIn</Button>}
        </div>
      </div>

      {ideas.length > 0 && <div className="mt-5 grid gap-2 md:grid-cols-2 xl:grid-cols-3">{ideas.map((idea, index) => <button key={`${idea}-${index}`} type="button" aria-pressed={selectedIdea === idea} onClick={() => { setSelectedIdea(idea); setSelectedPostId(null); }} className={cn("min-h-11 rounded-lg border bg-surface-raised p-3 text-left text-xs leading-5 outline-none transition-colors hover:border-brand/35 hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none", selectedIdea === idea ? "border-brand/55 text-foreground" : "border-ui text-muted")}>{idea}</button>)}</div>}

      {selectedIdea && (
        <div className="mt-4 border-l-2 border-brand/45 bg-brand/8 px-4 py-3">
          <p className="text-xs font-semibold text-brand-light">Writing direction — not post copy</p>
          <p className="mt-1 text-sm leading-6 text-foreground">{selectedIdea}</p>
          <p className="mt-1 text-xs leading-5 text-muted">Write an original, evidence-grounded post below. TalentLaunch will never publish this planning prompt as the post body.</p>
        </div>
      )}

      <div className="mt-5">
        <Textarea value={content} onChange={(event) => setContent(event.target.value)} rows={10} maxLength={3_000} aria-label="LinkedIn post draft" placeholder="Write the actual LinkedIn post in your own words..." />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-1.5">{visibleEvidence.map((item) => <span key={item} className="rounded-full border border-success/25 bg-success/8 px-2 py-1 text-xs text-success-light">Evidence: {item}</span>)}</div><span className={remaining < 100 ? "text-xs text-warning-light" : "text-xs text-subtle"}>{remaining.toLocaleString()} characters left</span></div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Button variant="secondary" size="sm" onClick={() => submit("draft")} disabled={Boolean(busy) || content.trim().length < 20}><PencilLine className="h-4 w-4" />{busy === "draft" ? "Saving..." : selectedPostId ? "Update draft" : "Save draft"}</Button>
        <Button size="sm" onClick={() => submit("publish")} disabled={Boolean(busy) || !connected || content.trim().length < 20}><Send className="h-4 w-4" />{busy === "publish" ? "Publishing..." : "Approve and publish"}</Button>
        <div className="w-full sm:ml-auto sm:w-auto"><Label htmlFor="linkedin-publish-later">Publish later</Label><Input id="linkedin-publish-later" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} min={minimumScheduleValue()} /></div>
        <Button variant="secondary" size="sm" onClick={() => submit("schedule")} disabled={Boolean(busy) || !connected || !scheduledAt || content.trim().length < 20}><CalendarClock className="h-4 w-4" />{busy === "schedule" ? "Scheduling..." : "Approve and schedule"}</Button>
      </div>
      {!connected && <p className="mt-3 text-xs text-subtle">Drafting works without OAuth. Connect only when you are ready to publish.</p>}
      {error && <Alert tone="danger" className="mt-4">{error}</Alert>}
      {message && <Alert tone="success" className="mt-4"><Check className="h-4 w-4" />{message}</Alert>}

      {posts.length > 0 && <div className="mt-6 border-t border-ui pt-4"><h4 className="text-xs font-semibold text-foreground">Recent posts</h4><div className="mt-3 divide-y divide-ui border-y border-ui">{posts.slice(0, 6).map((post) => <article key={post.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-xs font-medium capitalize text-foreground">{post.status}</span>{post.scheduledAt && <span className="text-xs text-subtle">{new Date(post.scheduledAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>}</div><p className="mt-1 line-clamp-2 whitespace-pre-line text-xs leading-5 text-muted">{post.content}</p>{post.errorMessage && <p className="mt-1 text-xs text-danger-light">{post.errorMessage}</p>}</div>{["draft", "failed"].includes(post.status) && <Button variant="ghost" size="sm" onClick={() => { setSelectedPostId(post.id); setSelectedIdea(null); setContent(post.content); }}>Edit</Button>}{post.providerPostUrn?.startsWith("urn:li:") && <a href={`https://www.linkedin.com/feed/update/${encodeURIComponent(post.providerPostUrn)}`} target="_blank" rel="noreferrer" className={buttonStyles({ variant: "ghost", size: "sm" })}>View<ExternalLink className="h-3.5 w-3.5" /></a>}</article>)}</div></div>}
    </Card>
  );
}

function minimumScheduleValue(): string {
  const date = new Date(Date.now() + 5 * 60_000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
