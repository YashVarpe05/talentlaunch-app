"use client";

import { useMemo, useState } from "react";
import { Accessibility, Check, CircleCheck, CircleX, ExternalLink, Gauge, GitBranch, Globe2, RefreshCw, SearchCheck, ShieldCheck, X } from "lucide-react";
import { Alert, Progress } from "@/components/ui/feedback";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, StatCard } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import type { PortfolioIntelligenceState, StoredPortfolioRecommendation } from "@/lib/portfolio-intelligence-repository";
import type { PortfolioScore } from "@/lib/portfolio-intelligence";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Envelope = { data?: PortfolioIntelligenceState | null; detail?: string; error?: string };

export function PortfolioWorkspace({ initialState, initialUrl = "", unavailableReason = null }: { initialState: PortfolioIntelligenceState | null; initialUrl?: string; unavailableReason?: string | null }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [state, setState] = useState(initialState);
  const [url, setUrl] = useState(initialState?.intelligence.url ?? initialUrl);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(unavailableReason);
  const [recommendationFilter, setRecommendationFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const recommendations = useMemo(() => state?.recommendations.filter((item) => recommendationFilter === "all" || item.status === recommendationFilter) ?? [], [state, recommendationFilter]);

  async function analyze(force: boolean) {
    setBusy("analysis");
    setError(null);
    try {
      const response = await authenticatedFetch("/api/portfolio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, force }) });
      const payload = await response.json() as Envelope;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Portfolio analysis failed.");
      setState(payload.data);
      setUrl(payload.data.intelligence.url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Portfolio analysis failed."); }
    finally { setBusy(null); }
  }

  async function decide(item: StoredPortfolioRecommendation, decision: "approved" | "rejected") {
    setBusy(item.id);
    setError(null);
    try {
      const response = await authenticatedFetch(`/api/portfolio/recommendations/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const payload = await response.json() as Envelope;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Recommendation could not be reviewed.");
      setState(payload.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Recommendation could not be reviewed."); }
    finally { setBusy(null); }
  }

  if (!state) return (
    <div className="mx-auto max-w-3xl py-8">
      <div className="text-center"><Globe2 className="mx-auto h-10 w-10 text-brand-light" /><h1 className="mt-4 text-3xl font-semibold">Portfolio Intelligence</h1><p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted">Import your public portfolio as structured career evidence. Talent Launch checks projects, content, accessibility, SEO, performance, and cross-platform consistency.</p></div>
      <Card className="mt-8 p-6">
        <Label htmlFor="portfolio-url">Portfolio URL</Label>
        <div className="flex flex-col gap-3 sm:flex-row"><Input id="portfolio-url" type="url" inputMode="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://yourname.dev" maxLength={2_048} disabled={Boolean(busy)} className="h-11" /><Button variant="primary" size="lg" onClick={() => analyze(false)} disabled={Boolean(busy) || !url.trim()}>{busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <SearchCheck className="h-4 w-4" />}{busy ? "Analyzing" : "Analyze portfolio"}</Button></div>
        <div className="mt-4 grid gap-2 text-xs text-subtle sm:grid-cols-3"><span>Public pages only</span><span>Robots rules respected</span><span>No automatic edits</span></div>
      </Card>
      {error && <Alert tone="danger" className="mt-4">{error}</Alert>}
    </div>
  );

  const intelligence = state.intelligence;
  const lighthouse = intelligence.lighthouse;
  const verifiedProjects = intelligence.verification.verifiedProjects.filter((project) => project.sources.length > 1);
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="flex items-center gap-2"><h1 className="text-2xl font-semibold">Portfolio Intelligence</h1><span className="rounded border border-white/10 px-2 py-0.5 text-[10px] uppercase text-subtle">v{state.versionNumber}</span></div><p className="mt-1 text-sm text-muted">{intelligence.domain} · {intelligence.platform}{intelligence.framework ? ` · ${intelligence.framework}` : ""}</p></div>
        <div className="flex flex-wrap gap-2"><a href={intelligence.url} target="_blank" rel="noreferrer" className={buttonStyles({ size: "sm" })}>Open site <ExternalLink className="h-3.5 w-3.5" /></a><Button variant="primary" size="sm" onClick={() => analyze(true)} disabled={Boolean(busy)}><RefreshCw className={`h-3.5 w-3.5 ${busy === "analysis" ? "animate-spin" : ""}`} />Refresh analysis</Button></div>
      </header>
      {error && <Alert tone="danger">{error}</Alert>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6" aria-label="Portfolio summary">
        <StatCard label="Portfolio health" value={`${intelligence.overallScore}`} detail="out of 100" icon={<Gauge className="h-4 w-4" />} />
        <StatCard label="Pages analyzed" value={intelligence.crawl.pages.length} detail={`${intelligence.crawl.fetchErrors.length} crawl warnings`} icon={<Globe2 className="h-4 w-4" />} />
        <StatCard label="Projects found" value={intelligence.crawl.projects.length} detail={`${verifiedProjects.length} cross-verified`} icon={<GitBranch className="h-4 w-4" />} />
        <StatCard label="Skills found" value={intelligence.evidence.skills.length} detail={`${intelligence.verification.verifiedSkills.length} supported elsewhere`} icon={<ShieldCheck className="h-4 w-4" />} />
        <StatCard label="Needs review" value={state.recommendations.filter((item) => item.status === "pending").length} detail="recommendations" icon={<SearchCheck className="h-4 w-4" />} />
        <StatCard label="Core Web Vitals" value={lighthouse.coreWebVitals.replaceAll("_", " ")} detail={lighthouse.status === "available" ? "PageSpeed mobile" : "field data unavailable"} icon={<Accessibility className="h-4 w-4" />} />
      </section>

      {lighthouse.status !== "available" && <Alert tone="warning" title="Lighthouse data unavailable">Static portfolio checks are still complete. Configure PageSpeed Insights in Admin Integrations for rendered performance, accessibility, best-practices, SEO, and Core Web Vitals measurements.</Alert>}
      {intelligence.crawl.rendering === "unavailable" && <Alert tone="warning" title="Rendered website content unavailable">This website returned a minimal JavaScript shell. Configure Browser Rendering in Admin Integrations, then refresh the analysis to inspect the public content users see.</Alert>}

      <section aria-labelledby="portfolio-scores"><div className="mb-3 flex items-end justify-between gap-3"><div><h2 id="portfolio-scores" className="font-semibold">Portfolio health</h2><p className="mt-1 text-xs text-subtle">Every score includes the signal, why it matters, evidence, and expected improvement.</p></div><span className="text-xs text-subtle">Analyzed {new Date(intelligence.generatedAt).toLocaleString()}</span></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">{intelligence.scores.map((item) => <PortfolioScoreCard key={item.id} item={item} />)}</div></section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
        <div className="min-w-0"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-semibold">Improvement queue</h2><p className="mt-1 text-xs text-subtle">Approval records intent; Talent Launch never edits the website.</p></div><Select aria-label="Filter portfolio recommendations" value={recommendationFilter} onChange={(event) => setRecommendationFilter(event.target.value as typeof recommendationFilter)} className="w-auto"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></Select></div><div className="mt-3 divide-y divide-ui border-y border-ui">{recommendations.map((item) => <RecommendationRow key={item.id} item={item} busy={busy === item.id} onDecision={decide} />)}{!recommendations.length && <p className="py-8 text-center text-sm text-subtle">No recommendations match this filter.</p>}</div></div>
        <div><h2 className="font-semibold">Runtime evidence</h2><div className="mt-3 divide-y divide-ui border-y border-ui"><RuntimeMetric label="Performance" value={lighthouse.performance} /><RuntimeMetric label="Accessibility" value={lighthouse.accessibility} /><RuntimeMetric label="Best practices" value={lighthouse.bestPractices} /><RuntimeMetric label="SEO" value={lighthouse.seo} /><RuntimeMetric label="LCP" value={lighthouse.metrics.largestContentfulPaintMs} suffix=" ms" /><RuntimeMetric label="FCP" value={lighthouse.metrics.firstContentfulPaintMs} suffix=" ms" /><RuntimeMetric label="CLS" value={lighthouse.metrics.cumulativeLayoutShift} /></div>{lighthouse.opportunities.length > 0 && <div className="mt-5"><h3 className="text-sm font-medium">Top performance opportunities</h3><div className="mt-2 divide-y divide-ui border-y border-ui">{lighthouse.opportunities.slice(0, 5).map((item) => <div key={item.id} className="py-3"><p className="text-sm font-medium">{item.title}</p><p className="mt-1 text-xs leading-5 text-subtle">{item.description}</p></div>)}</div></div>}</div>
      </section>

      <section><h2 className="font-semibold">Cross-platform project verification</h2><div className="mt-3 overflow-x-auto border-y border-ui"><table className="w-full min-w-[700px] text-left text-sm"><thead className="text-xs text-subtle"><tr><th className="py-3 pr-4 font-medium">Project</th><th className="px-4 py-3 font-medium">Sources</th><th className="px-4 py-3 font-medium">Confidence</th><th className="pl-4 py-3 font-medium">Status</th></tr></thead><tbody className="divide-y divide-ui">{intelligence.verification.verifiedProjects.map((project) => <tr key={project.name}><td className="py-3 pr-4 font-medium">{project.name}</td><td className="px-4 py-3 text-muted">{project.sources.join(" · ")}</td><td className="px-4 py-3 tabular-nums">{project.confidence}%</td><td className="pl-4 py-3">{project.sources.length > 1 ? <span className="inline-flex items-center gap-1 text-success-light"><CircleCheck className="h-4 w-4" />Cross-verified</span> : <span className="inline-flex items-center gap-1 text-warning-light"><CircleX className="h-4 w-4" />Portfolio only</span>}</td></tr>)}{!intelligence.verification.verifiedProjects.length && <tr><td colSpan={4} className="py-8 text-center text-subtle">No structured projects were detected.</td></tr>}</tbody></table></div></section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(260px,0.6fr)]"><div><h2 className="font-semibold">Crawled pages</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{intelligence.crawl.pages.map((page) => <Card key={page.url} className="min-w-0 p-4"><div className="flex items-center justify-between gap-2"><span className="rounded border border-ui px-1.5 py-0.5 text-[10px] uppercase text-subtle">{page.type.replaceAll("_", " ")}</span><span className="text-[10px] text-subtle">{page.responseMs} ms</span></div><p className="mt-2 truncate text-sm font-medium" title={page.title ?? page.path}>{page.title ?? page.path}</p><p className="mt-2 text-xs text-subtle">{page.wordCount} words · {page.images} images · {page.internalLinks} internal links</p></Card>)}</div></div><div><h2 className="font-semibold">Analysis history</h2><div className="mt-3 divide-y divide-ui border-y border-ui">{state.history.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-xs"><div className="min-w-0"><p className="truncate font-medium">v{item.versionNumber} · {new URL(item.url).hostname}</p><p className="mt-1 text-subtle">{new Date(item.generatedAt).toLocaleString()}</p></div><span className="text-lg font-semibold tabular-nums">{item.score}</span></div>)}</div></div></section>

      <details className="border-t border-ui pt-4 text-xs text-subtle"><summary className="cursor-pointer">Method and limits</summary><p className="mt-3">Content analysis: {intelligence.crawl.rendering === "rendered" ? "JavaScript-rendered public HTML" : intelligence.crawl.rendering === "unavailable" ? "incomplete server shell" : "server-returned public HTML"}.</p><ul className="mt-3 space-y-1">{intelligence.limitations.map((item) => <li key={item}>{item}</li>)}</ul></details>
    </div>
  );
}

function PortfolioScoreCard({ item }: { item: PortfolioScore }) { return <Card as="article" className="p-4" title={item.why}><div className="flex items-start justify-between gap-2"><h3 className="text-xs font-medium text-muted">{item.label}</h3><span className={`text-xl font-semibold tabular-nums ${scoreTone(item.score)}`}>{item.score}</span></div><Progress className="mt-3" value={item.score} /><dl className="mt-3 space-y-2 text-[11px] leading-4"><div><dt className="text-subtle">What</dt><dd>{item.what}</dd></div><div><dt className="text-subtle">Why</dt><dd>{item.why}</dd></div><div><dt className="text-subtle">Evidence</dt><dd>{item.evidence.slice(0, 2).join("; ")}</dd></div><div><dt className="text-subtle">Expected improvement</dt><dd className="text-success-light/80">{item.expectedImprovement}</dd></div></dl></Card>; }

function RecommendationRow({ item, busy, onDecision }: { item: StoredPortfolioRecommendation; busy: boolean; onDecision: (item: StoredPortfolioRecommendation, decision: "approved" | "rejected") => void }) { return <article className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-medium">{item.title}</h3><span className={`rounded border px-1.5 py-0.5 text-[9px] uppercase ${item.priority === "critical" ? "border-danger/30 text-danger-light" : item.priority === "high" ? "border-warning/30 text-warning-light" : "border-ui text-subtle"}`}>{item.priority}</span><span className="text-[10px] uppercase text-subtle">{item.category.replaceAll("_", " ")}</span></div><p className="mt-2 text-sm leading-5 text-muted">{item.why}</p></div>{item.status === "pending" ? <div className="flex gap-2"><Button size="sm" variant="secondary" disabled={busy} onClick={() => onDecision(item, "rejected")}><X className="h-3.5 w-3.5" />Reject</Button><Button size="sm" variant="primary" disabled={busy} onClick={() => onDecision(item, "approved")}><Check className="h-3.5 w-3.5" />Approve</Button></div> : <span className="text-xs capitalize text-subtle">{item.status}</span>}</div><dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3"><div><dt className="text-subtle">Evidence</dt><dd className="mt-1">{item.evidence.join("; ")}</dd></div><div><dt className="text-subtle">Expected impact</dt><dd className="mt-1">{item.expectedImpact}</dd></div><div><dt className="text-subtle">Effort</dt><dd className="mt-1 capitalize">{item.difficulty} · {item.estimatedTime}</dd></div></dl></article>; }

function RuntimeMetric({ label, value, suffix = "" }: { label: string; value: number | null; suffix?: string }) { return <div className="flex items-center justify-between gap-3 py-3 text-sm"><span className="text-muted">{label}</span><span className="font-medium tabular-nums">{value == null ? "Unavailable" : `${Math.round(value * 1000) / 1000}${suffix}`}</span></div>; }
function scoreTone(score: number): string { return score >= 75 ? "text-success-light" : score >= 50 ? "text-warning-light" : "text-danger-light"; }
