"use client";

import { useMemo, useState } from "react";
import { BrainCircuit, CheckCircle2, Clock3, Download, GitBranch, Lightbulb, Plus, RefreshCw, ShieldCheck, Target, Trash2 } from "lucide-react";
import type { CareerGraphNode, CareerMemory, CareerMemoryInsight } from "@/lib/career-memory";
import type { CareerMemorySettings, CareerMemoryState } from "@/lib/career-memory-repository";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { Alert, Progress } from "@/components/ui/feedback";

type ApiPayload<T> = { data?: T; detail?: string; error?: string };

export function CareerMemoryDashboard({ initialState }: { initialState: CareerMemoryState }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [state, setState] = useState(initialState);
  const [nodeType, setNodeType] = useState("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goalRole, setGoalRole] = useState(""); const [goalCompany, setGoalCompany] = useState(""); const [goalTech, setGoalTech] = useState("");
  const [learningSkill, setLearningSkill] = useState(""); const [learningActivity, setLearningActivity] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const memory = state.memory;
  const nodeTypes = useMemo(() => [...new Set(memory.graph.nodes.map((node) => node.type))].sort(), [memory.graph.nodes]);
  const visibleNodes = useMemo(() => memory.graph.nodes.filter((node) => nodeType === "all" || node.type === nodeType).slice(0, 60), [memory.graph.nodes, nodeType]);

  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await authenticatedFetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
    const payload = await response.json() as ApiPayload<T>;
    if (!response.ok || payload.data === undefined) throw new Error(payload.detail ?? payload.error ?? "Request failed.");
    return payload.data;
  }

  async function refresh() {
    setBusy("refresh"); setError(null);
    try { setState(await request<CareerMemoryState>("/api/v1/career-memory", { method: "POST" })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Career Memory refresh failed."); }
    finally { setBusy(null); }
  }

  async function addGoal() {
    if (!goalRole.trim() && !goalCompany.trim()) { setError("Add a target role or company."); return; }
    setBusy("goal"); setError(null);
    try {
      await request("/api/v1/career-memory/goals", { method: "POST", body: JSON.stringify({ targetRole: goalRole, targetCompany: goalCompany, preferredTechnologies: goalTech.split(","), progress: 0, status: "active" }) });
      setGoalRole(""); setGoalCompany(""); setGoalTech(""); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Goal could not be saved."); setBusy(null); }
  }

  async function addLearning() {
    if (!learningSkill.trim() || !learningActivity.trim()) { setError("Add a skill and learning activity."); return; }
    setBusy("learning"); setError(null);
    try {
      await request("/api/v1/career-memory/learning", { method: "POST", body: JSON.stringify({ skill: learningSkill, activity: learningActivity, status: "in_progress", progress: 10 }) });
      setLearningSkill(""); setLearningActivity(""); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Learning record could not be saved."); setBusy(null); }
  }

  async function changeSetting(key: keyof Omit<CareerMemorySettings, "updatedAt">, value: boolean) {
    setBusy(key); setError(null);
    try { const settings = await request<CareerMemorySettings>("/api/v1/career-memory/settings", { method: "PATCH", body: JSON.stringify({ [key]: value }) }); setState((current) => ({ ...current, settings })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Privacy setting could not be saved."); }
    finally { setBusy(null); }
  }

  async function removeMemory() {
    if (deleteConfirmation !== "DELETE CAREER MEMORY") return;
    setBusy("delete"); setError(null);
    try { await request("/api/v1/career-memory", { method: "DELETE", body: JSON.stringify({ confirmation: deleteConfirmation }) }); window.location.assign("/dashboard/career"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Career Memory could not be deleted."); setBusy(null); }
  }

  return <div className="space-y-8">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><div className="flex items-center gap-2"><BrainCircuit className="h-5 w-5 text-brand-light" /><h1 className="text-2xl font-semibold tracking-tight">Career Memory</h1></div><p className="mt-2 max-w-2xl text-sm text-foreground/55">A versioned record of your career evidence, relationships, goals, and progress. Source records are never overwritten.</p></div><div className="flex gap-2"><a href="/api/v1/career-memory/export" className="inline-flex h-9 items-center gap-2 rounded-md border border-ui px-3 text-sm text-muted hover:bg-white/5"><Download className="h-4 w-4" />Export</a><Button onClick={refresh} disabled={busy !== null}><RefreshCw className={`h-4 w-4 ${busy === "refresh" ? "animate-spin" : ""}`} />Refresh</Button></div></header>
    {error && <Alert tone="danger">{error}</Alert>}
    <section className="border-y border-ui py-5" aria-labelledby="memory-value-title"><h2 id="memory-value-title" className="font-semibold">How Career Memory helps</h2><div className="mt-4 grid gap-5 md:grid-cols-3"><div><p className="text-sm font-medium">Keeps evidence consistent</p><p className="mt-1 text-xs leading-5 text-muted">Connects Resume, LinkedIn, GitHub, Portfolio, and applications so conflicting claims are easier to find before a recruiter does.</p></div><div><p className="text-sm font-medium">Makes guidance personal</p><p className="mt-1 text-xs leading-5 text-muted">Remembers verified skills, completed work, accepted recommendations, and goals so later AI guidance needs less repeated context.</p></div><div><p className="text-sm font-medium">Shows real progress</p><p className="mt-1 text-xs leading-5 text-muted">Tracks how evidence, project depth, interview readiness, and learning activity change across versioned snapshots.</p></div></div><p className="mt-4 text-xs text-subtle">It is a derived private record, not a public profile. You control included sources, can export it, and can delete it without deleting the original Resume or application data.</p></section>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Career Memory summary"><Metric label="Graph health" value={memory.summary.graphHealth} detail={`${memory.summary.nodes} entities`} /><Metric label="Career growth" value={memory.summary.careerGrowth} detail={`Snapshot v${state.versionNumber}`} /><Metric label="Verified claims" value={memory.summary.verifiedClaims} plain detail={`${memory.summary.needsEvidenceClaims} need evidence`} /><Metric label="Recommendation fit" value={memory.summary.recommendationAcceptanceRate} detail={`${memory.recommendations.length} remembered`} /></section>

    <section className="grid gap-7 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
      <div className="min-w-0 border-y border-ui py-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Knowledge graph</h2><p className="mt-1 text-xs text-muted">Evidence-backed entities. Confidence never replaces source evidence.</p></div><Select aria-label="Filter graph entities" className="w-48" value={nodeType} onChange={(event) => setNodeType(event.target.value)}><option value="all">All entities</option>{nodeTypes.map((type) => <option key={type} value={type}>{label(type)}</option>)}</Select></div><div className="mt-4 grid max-h-[520px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">{visibleNodes.map((node) => <NodeRow key={node.id} node={node} />)}{!visibleNodes.length && <p className="py-8 text-sm text-muted">No entities in this category.</p>}</div></div>
      <div className="border-y border-ui py-5"><div className="flex items-center gap-2"><GitBranch className="h-4 w-4 text-sky-300" /><h2 className="font-semibold">Relationships</h2></div><div className="mt-4 max-h-[520px] space-y-2 overflow-y-auto pr-1">{memory.graph.edges.slice(0, 80).map((edge) => <div key={edge.id} className="rounded-md border border-ui px-3 py-2"><div className="flex items-center justify-between gap-2"><span className="text-[10px] font-medium text-sky-200">{label(edge.type)}</span><span className="text-[10px] text-subtle">{edge.confidence}%</span></div><p className="mt-1 truncate text-xs text-muted">{nodeLabel(memory, edge.from)} → {nodeLabel(memory, edge.to)}</p></div>)}</div></div>
    </section>

    <section><div className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-200" /><h2 className="font-semibold">Memory insights</h2></div><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{memory.insights.map((insight) => <Insight key={insight.id} insight={insight} />)}{!memory.insights.length && <p className="border-y border-ui py-8 text-sm text-muted">More than one snapshot is needed for trend insights.</p>}</div></section>

    <section className="grid gap-7 xl:grid-cols-2"><Evolution title="Skill evolution" rows={memory.skillEvolution.slice(0, 30).map((item) => ({ key: item.nodeId, title: item.skill, score: item.confidence, detail: `${item.sources.join(" + ") || "No evidence"} · ${item.history.length} snapshots` }))} /><Evolution title="Project evolution" rows={memory.projectEvolution.slice(0, 30).map((item) => ({ key: item.nodeId, title: item.project, score: item.confidence, detail: `${item.technologies.slice(0, 5).join(", ") || "Technology evidence pending"} · ${item.sources.length} sources` }))} /></section>

    <section className="border-y border-ui py-5"><div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-brand-light" /><h2 className="font-semibold">Unified timeline</h2></div><div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">{memory.timeline.slice(0, 30).map((item) => <div key={item.id} className="rounded-md border border-ui p-3"><div className="flex items-center justify-between gap-2"><span className="text-[10px] uppercase text-subtle">{label(item.source)}</span><time className="text-[10px] text-subtle">{new Date(item.occurredAt).toLocaleDateString()}</time></div><p className="mt-1 text-sm font-medium">{item.title}</p>{item.summary && <p className="mt-1 line-clamp-2 text-xs text-muted">{item.summary}</p>}</div>)}</div></section>

    <section className="grid gap-7 xl:grid-cols-2"><div><div className="flex items-center gap-2"><Target className="h-4 w-4 text-emerald-300" /><h2 className="font-semibold">Career goals</h2></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="Target role" value={goalRole} onChange={setGoalRole} placeholder="Product Engineer" /><Field label="Target company" value={goalCompany} onChange={setGoalCompany} placeholder="Optional" /><div className="sm:col-span-2"><Field label="Preferred technologies" value={goalTech} onChange={setGoalTech} placeholder="React, TypeScript, PostgreSQL" /></div></div><Button className="mt-3" onClick={addGoal} disabled={busy !== null}><Plus className="h-4 w-4" />Save goal</Button><div className="mt-4 space-y-2">{memory.goals.map((goal) => <div key={goal.id} className="rounded-md border border-ui p-3"><div className="flex justify-between gap-3"><p className="text-sm font-medium">{goal.targetRole || goal.targetCompany || goal.targetIndustry}</p><span className="text-xs text-muted">{goal.progress}%</span></div><Progress value={goal.progress} className="mt-2" /><p className="mt-2 text-xs text-subtle">{[goal.targetCompany, goal.targetIndustry, ...goal.preferredTechnologies].filter(Boolean).join(" · ")}</p></div>)}</div></div>
      <div><div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-sky-300" /><h2 className="font-semibold">Learning progress</h2></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="Skill" value={learningSkill} onChange={setLearningSkill} placeholder="System design" /><Field label="Activity" value={learningActivity} onChange={setLearningActivity} placeholder="Complete course and project" /></div><Button className="mt-3" onClick={addLearning} disabled={busy !== null}><Plus className="h-4 w-4" />Track learning</Button><div className="mt-4 space-y-2">{memory.learning.map((item) => <div key={item.id} className="rounded-md border border-ui p-3"><div className="flex justify-between gap-3"><p className="text-sm font-medium">{item.skill}</p><span className="text-xs text-muted">{item.progress}%</span></div><p className="mt-1 text-xs text-muted">{item.activity}</p><Progress value={item.progress} className="mt-2" /></div>)}</div></div></section>

    <section className="border-t border-ui pt-6"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-300" /><h2 className="font-semibold">Privacy and control</h2></div><p className="mt-2 text-sm text-muted">AI context is encrypted and excludes contact details. Disabling memory stops new snapshots; deleting memory does not delete your source resume, applications, or connected profiles.</p><div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-5">{settingRows(state.settings).map((item) => <label key={item.key} className="flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-md border border-ui px-3 py-2 text-xs"><span>{item.label}</span><input type="checkbox" checked={item.value} disabled={busy !== null} onChange={(event) => changeSetting(item.key, event.target.checked)} className="h-4 w-4 accent-brand" /></label>)}</div><details className="mt-6 rounded-md border border-rose-400/20 p-4"><summary className="cursor-pointer text-sm font-medium text-rose-200">Delete derived Career Memory</summary><p className="mt-2 text-xs text-muted">This permanently removes snapshots, graph data, goals, learning records, and recommendation memory.</p><div className="mt-3 flex flex-wrap gap-2"><Input aria-label="Delete confirmation" className="max-w-xs" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} placeholder="DELETE CAREER MEMORY" /><Button variant="danger" onClick={removeMemory} disabled={deleteConfirmation !== "DELETE CAREER MEMORY" || busy !== null}><Trash2 className="h-4 w-4" />Delete memory</Button></div></details></section>
  </div>;
}

function Metric({ label: text, value, detail, plain = false }: { label: string; value: number; detail: string; plain?: boolean }) { return <div className="rounded-lg border border-ui bg-surface p-4"><p className="text-xs text-muted">{text}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}{plain ? "" : "%"}</p>{!plain && <Progress className="mt-2" value={value} />}<p className="mt-2 text-[11px] text-subtle">{detail}</p></div>; }
function NodeRow({ node }: { node: CareerGraphNode }) { return <div className="rounded-md border border-ui p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-medium">{node.label}</p><p className="mt-1 text-[10px] uppercase text-subtle">{label(node.type)} · {label(node.verificationStatus)}</p></div><span className="text-xs tabular-nums text-brand-light">{node.confidence}%</span></div><p className="mt-2 text-[11px] text-muted">{node.evidence.length} evidence source{node.evidence.length === 1 ? "" : "s"}</p></div>; }
function Insight({ insight }: { insight: CareerMemoryInsight }) { return <div className="rounded-md border border-ui bg-surface p-4"><div className="flex justify-between gap-3"><p className="text-sm font-medium">{insight.title}</p><span className="text-xs text-brand-light">{insight.confidence}%</span></div><p className="mt-2 text-xs leading-5 text-muted">{insight.explanation}</p><p className="mt-2 text-[11px] text-subtle">Evidence: {insight.evidence.join("; ")}</p></div>; }
function Evolution({ title, rows }: { title: string; rows: Array<{ key: string; title: string; score: number; detail: string }> }) { return <div className="border-y border-ui py-5"><h2 className="font-semibold">{title}</h2><div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">{rows.map((row) => <div key={row.key}><div className="flex justify-between gap-3 text-sm"><span className="truncate font-medium">{row.title}</span><span className="text-brand-light">{row.score}%</span></div><Progress className="mt-1.5" value={row.score} /><p className="mt-1 text-[10px] text-subtle">{row.detail}</p></div>)}</div></div>; }
function Field({ label: text, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) { const id = `memory-${text.toLowerCase().replaceAll(" ", "-")}`; return <div><Label htmlFor={id}>{text}</Label><Input id={id} className="mt-1.5" value={value} maxLength={200} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></div>; }
function nodeLabel(memory: CareerMemory, id: string): string { return memory.graph.nodes.find((node) => node.id === id)?.label ?? id; }
function label(value: string): string { return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function settingRows(settings: CareerMemorySettings) { return [
  { key: "memoryEnabled" as const, label: "Career Memory", value: settings.memoryEnabled },
  { key: "aiContextEnabled" as const, label: "AI context", value: settings.aiContextEnabled },
  { key: "includeApplications" as const, label: "Applications", value: settings.includeApplications },
  { key: "includeInterviews" as const, label: "Interviews", value: settings.includeInterviews },
  { key: "includeLearning" as const, label: "Learning", value: settings.includeLearning },
]; }
