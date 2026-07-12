"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Copy,
  Download,
  EyeOff,
  FileClock,
  FileText,
  FilePlus2,
  GripVertical,
  History,
  LoaderCircle,
  MoveDown,
  MoveUp,
  Plus,
  Printer,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { DocumentEditor, type EditorAiPreset } from "./document-editor";
import { DEFAULT_BUILDER_SETTINGS, RESUME_TEMPLATES, getResumeTemplate, normalizeBuilderSettings, type ResumeBuilderSettings } from "@/lib/resume-templates";
import { joinResumeMarkdown, splitResumeMarkdown, type ResumeMarkdownSection } from "@/lib/resume-variants";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Variant = { id: string; name: string; type: string; targetRole: string | null; company: string | null; baseVersionId: string; applicationId: string | null; status: string; updatedAt: string };
type Version = { id: string; versionNumber: number; creationReason: string; createdAt: string; readyAt: string | null; contentHash: string };
type BuilderState = {
  baseResumeId: string;
  baseVersionId: string;
  baseVersionNumber: number;
  baseMarkdown: string;
  baseContentHash: string;
  draft: { id: string; title: string; markdown: string; settings: ResumeBuilderSettings; hiddenSections: Record<string, string>; updatedAt: string } | null;
  staleDraft: boolean;
  variants: Variant[];
  versions: Version[];
  profileSuggestions: { id: string; status: "pending" | "approved" | "rejected"; whatChanged: string; why: string; expectedImprovement: string; confidence: number }[];
};

type ApiEnvelope<T> = { data?: T; detail?: string; error?: string };

function draftFingerprint(input: {
  baseVersionId: string;
  markdown: string;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
  title: string;
}): string {
  return JSON.stringify(input);
}

const SECTION_TYPES = ["Summary", "Experience", "Projects", "Education", "Skills", "Certificates", "Awards", "Volunteer", "Research", "Leadership", "Languages", "References", "Custom Section"];
const AI_PRESETS: EditorAiPreset[] = [
  { label: "Rewrite summary", kind: "summary", technique: "direct" },
  { label: "Improve bullet", kind: "bullet", technique: "direct" },
  { label: "STAR bullet", kind: "experience", technique: "star" },
  { label: "XYZ bullet", kind: "achievement", technique: "xyz" },
  { label: "Rewrite project", kind: "project", technique: "direct" },
  { label: "Improve grammar", kind: "grammar", technique: "grammar" },
  { label: "Improve ATS", kind: "ats_keywords", technique: "direct" },
  { label: "Improve keywords", kind: "ats_keywords", technique: "direct" },
  { label: "Improve readability", kind: "tone", technique: "tone" },
];

const INSPECTOR_PANELS = [
  { id: "design", label: "Design", icon: Settings2 },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "variants", label: "Variants", icon: FilePlus2 },
  { id: "history", label: "History", icon: History },
] as const;

const MOBILE_SURFACES = [
  { id: "outline", label: "Outline", icon: GripVertical },
  { id: "document", label: "Resume", icon: FileText },
  { id: "tools", label: "Tools", icon: Settings2 },
] as const;

export function BuilderWorkspace({ initialState, canAi, canExport }: { initialState: BuilderState; canAi: boolean; canExport: boolean }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [baseVersionId, setBaseVersionId] = useState(initialState.baseVersionId);
  const [baseVersionNumber, setBaseVersionNumber] = useState(initialState.baseVersionNumber);
  const [baseMarkdown, setBaseMarkdown] = useState(initialState.baseMarkdown);
  const [markdown, setMarkdown] = useState(initialState.draft?.markdown ?? initialState.baseMarkdown);
  const [settings, setSettings] = useState(() => normalizeBuilderSettings(initialState.draft?.settings ?? DEFAULT_BUILDER_SETTINGS));
  const [hiddenSections, setHiddenSections] = useState<Record<string, string>>(initialState.draft?.hiddenSections ?? {});
  const [title, setTitle] = useState(initialState.draft?.title ?? "Master Resume Draft");
  const [variants, setVariants] = useState(initialState.variants);
  const [versions, setVersions] = useState(initialState.versions);
  const [activePanel, setActivePanel] = useState<"design" | "ai" | "variants" | "history">("design");
  const [revision, setRevision] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [message, setMessage] = useState(initialState.staleDraft ? "A draft from an older Base Resume was not reopened." : "");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addSection, setAddSection] = useState("Summary");
  const [draggedSection, setDraggedSection] = useState<string | null>(null);
  const [aiPreset, setAiPreset] = useState<EditorAiPreset>(AI_PRESETS[1]);
  const [zoom, setZoom] = useState<"fit" | "100">("fit");
  const [variantName, setVariantName] = useState("Role-specific Resume");
  const [variantType, setVariantType] = useState("custom");
  const [variantDetail, setVariantDetail] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [mobileSurface, setMobileSurface] = useState<"outline" | "document" | "tools">("document");
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const latestSave = useRef(draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title }));
  const saveStateRef = useRef(saveState);
  const sections = useMemo(() => splitResumeMarkdown(markdown).sections, [markdown]);
  const wordCount = useMemo(() => markdown.replace(/[#*_`>|-]/g, " ").trim().split(/\s+/).filter(Boolean).length, [markdown]);

  useEffect(() => {
    saveStateRef.current = saveState;
  }, [saveState]);

  useEffect(() => {
    function warnBeforeUnsavedExit(event: BeforeUnloadEvent) {
      if (saveStateRef.current === "saved") return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeUnsavedExit);
    return () => window.removeEventListener("beforeunload", warnBeforeUnsavedExit);
  }, []);

  const persistDraft = useCallback(async () => {
    const response = await authenticatedFetch("/api/v1/resume-builder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseVersionId, title, markdown, settings, hiddenSections }),
    });
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
    if (!response.ok) throw new Error(payload.detail ?? payload.error ?? "Save failed.");
    latestSave.current = draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title });
  }, [authenticatedFetch, baseVersionId, hiddenSections, markdown, settings, title]);

  const queueDraftSave = useCallback(() => {
    const queued = saveQueue.current.then(persistDraft, persistDraft);
    saveQueue.current = queued.then(() => undefined, () => undefined);
    return queued;
  }, [persistDraft]);

  useEffect(() => {
    const fingerprint = draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title });
    if (fingerprint === latestSave.current) return;
    setSaveState("unsaved");
    const timer = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        await queueDraftSave();
        setSaveState("saved");
      } catch (error) {
        setSaveState("error");
        setMessage(error instanceof Error ? error.message : "Autosave failed.");
      }
    }, 1_200);
    return () => window.clearTimeout(timer);
  }, [baseVersionId, hiddenSections, markdown, queueDraftSave, settings, title]);

  function replaceMarkdown(next: string, note?: string) {
    setMarkdown(next);
    setRevision((value) => value + 1);
    if (note) setMessage(note);
  }

  function updateSections(next: ResumeMarkdownSection[], note: string) {
    replaceMarkdown(joinResumeMarkdown({ header: splitResumeMarkdown(markdown).header, sections: next }), note);
  }

  function moveSection(key: string, direction: -1 | 1) {
    const index = sections.findIndex((section) => section.key === key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    updateSections(next, "Section order updated.");
  }

  function hideSection(section: ResumeMarkdownSection) {
    setHiddenSections((current) => ({ ...current, [section.key]: section.markdown }));
    updateSections(sections.filter((item) => item.key !== section.key), `${section.heading} hidden.`);
  }

  function showSection(key: string) {
    const stored = hiddenSections[key];
    if (!stored) return;
    const restored = splitResumeMarkdown(`# Resume\n\n${stored}`).sections[0];
    if (!restored) return;
    setHiddenSections((current) => Object.fromEntries(Object.entries(current).filter(([item]) => item !== key)));
    updateSections([...sections, { ...restored, key }], `${restored.heading} restored.`);
  }

  function duplicateSection(section: ResumeMarkdownSection) {
    const heading = `${section.heading} Copy`;
    const markdownCopy = section.markdown.replace(/^##\s+.+$/m, `## ${heading}`);
    const parsed = splitResumeMarkdown(`# Resume\n\n${markdownCopy}`).sections[0];
    if (parsed) updateSections([...sections, parsed], `${section.heading} duplicated.`);
  }

  function renameSection(section: ResumeMarkdownSection) {
    const heading = window.prompt("Section name", section.heading)?.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!heading) return;
    updateSections(sections.map((item) => item.key === section.key ? { ...item, heading, markdown: item.markdown.replace(/^##\s+.+$/m, `## ${heading}`) } : item), "Section renamed.");
  }

  function removeSection(section: ResumeMarkdownSection) {
    if (!window.confirm(`Delete ${section.heading}? Undo in the editor will not restore section-manager changes.`)) return;
    updateSections(sections.filter((item) => item.key !== section.key), `${section.heading} deleted.`);
  }

  function addNewSection() {
    const heading = addSection === "Custom Section" ? window.prompt("Custom section name", "Additional Information")?.trim() : addSection;
    if (!heading) return;
    const existing = new Set(sections.map((section) => section.heading.toLowerCase()));
    if (existing.has(heading.toLowerCase())) { setMessage(`${heading} already exists.`); return; }
    const parsed = splitResumeMarkdown(`# Resume\n\n## ${heading}\n\nAdd details here.`).sections[0];
    if (parsed) updateSections([...sections, parsed], `${heading} added.`);
  }

  const saveNow = useCallback(async () => {
    setBusy(true);
    setSaveState("saving");
    try {
      await queueDraftSave();
      setSaveState("saved");
      setMessage("Draft saved.");
    } catch (error) { setSaveState("error"); setMessage(error instanceof Error ? error.message : "Save failed."); }
    finally { setBusy(false); }
  }, [queueDraftSave]);

  useEffect(() => {
    function handleKeyboardSave(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveNow();
      }
    }
    window.addEventListener("keydown", handleKeyboardSave);
    return () => window.removeEventListener("keydown", handleKeyboardSave);
  }, [saveNow]);

  async function discardDraft() {
    if (!window.confirm("Discard this draft and return to the current Base Resume?")) return;
    setBusy(true);
    try {
      const response = await authenticatedFetch("/api/v1/resume-builder", { method: "DELETE" });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
      if (!response.ok) throw new Error(payload.detail ?? payload.error ?? "Draft could not be discarded.");
      setMarkdown(baseMarkdown); setSettings(DEFAULT_BUILDER_SETTINGS); setHiddenSections({}); setRevision((value) => value + 1);
      latestSave.current = draftFingerprint({ baseVersionId, markdown: baseMarkdown, settings: DEFAULT_BUILDER_SETTINGS, hiddenSections: {}, title });
      setSaveState("saved"); setMessage("Draft discarded. You are back on the current Base Resume.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Draft could not be discarded.");
    } finally {
      setBusy(false);
    }
  }

  async function publishVersion() {
    setBusy(true); setMessage("");
    try {
      const response = await authenticatedFetch("/api/resume/check/create-version", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ builderMarkdown: markdown }) });
      const payload = await response.json() as ApiEnvelope<{ versionId: string; versionNumber: number; createdAt: string }>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? "Version creation failed.");
      setBaseVersionId(payload.data.versionId); setBaseVersionNumber(payload.data.versionNumber); setBaseMarkdown(markdown);
      setVersions((current) => [{ id: payload.data!.versionId, versionNumber: payload.data!.versionNumber, creationReason: "builder_publish", createdAt: payload.data!.createdAt, readyAt: payload.data!.createdAt, contentHash: "" }, ...current]);
      setMessage(`Base Resume Version ${payload.data.versionNumber} created.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Version creation failed."); }
    finally { setBusy(false); }
  }

  async function createVariant() {
    setBusy(true); setMessage("");
    try {
      const response = await authenticatedFetch("/api/v1/resume-variants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: variantName, type: variantType, markdown, settings }) });
      const payload = await response.json() as ApiEnvelope<Variant>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? "Variant creation failed.");
      setVariants((current) => [payload.data!, ...current]); setMessage(`${payload.data.name} created.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Variant creation failed."); }
    finally { setBusy(false); }
  }

  async function inspectVariant(id: string) {
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}`);
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<Record<string, unknown>>;
      if (response.ok && payload.data) setVariantDetail(payload.data);
      else setMessage(payload.detail ?? payload.error ?? "Variant could not be loaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Variant could not be loaded.");
    }
  }

  async function restoreVariant(id: string) {
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}/restore`, { method: "POST" });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<{ markdown: string; settings: ResumeBuilderSettings }>;
      if (!response.ok || !payload.data) { setMessage(payload.detail ?? payload.error ?? "Variant restore failed."); return; }
      setMarkdown(payload.data.markdown); setSettings(normalizeBuilderSettings(payload.data.settings)); setRevision((value) => value + 1); setMessage("Variant merged into the working draft.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Variant restore failed.");
    }
  }

  async function archiveVariant(id: string) {
    if (!window.confirm("Archive this Resume Variant?")) return;
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}`, { method: "DELETE" });
      if (response.ok) setVariants((current) => current.filter((variant) => variant.id !== id));
      else {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        setMessage(payload.detail ?? payload.error ?? "Variant could not be archived.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Variant could not be archived.");
    }
  }

  async function restoreVersion(versionId: string) {
    if (!window.confirm("Restore this version as a new Base Resume version?")) return;
    try {
      const response = await authenticatedFetch(`/api/v1/resume-versions/${versionId}/restore`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      if (response.ok) window.location.reload();
      else {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        setMessage(payload.detail ?? payload.error ?? "Version restore failed.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Version restore failed.");
    }
  }

  async function exportResume(format: "pdf" | "docx" | "md" | "json" | "txt") {
    if (!canExport) { setMessage("Resume export is available on a configured paid plan."); return; }
    setBusy(true);
    try {
      const response = await authenticatedFetch(`/api/resume/export?format=${format}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ markdown, filename: title || "resume", options: settings }) });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        throw new Error(payload.detail ?? payload.error ?? "Export failed.");
      }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `${(title || "resume").replace(/[^\w.-]+/g, "_")}.${format}`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Export failed."); }
    finally { setBusy(false); }
  }

  function applyTemplate(templateId: ResumeBuilderSettings["templateId"]) {
    const preset = getResumeTemplate(templateId);
    setSettings(normalizeBuilderSettings({ ...preset, accentColor: preset.accent }));
  }

  return (
    <div className="min-w-0">
      <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-y border-ui bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:px-0" aria-label="Resume builder actions">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <input aria-label="Draft title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} className="h-9 min-w-36 max-w-64 flex-1 border-b border-ui bg-transparent px-1 text-sm font-medium outline-none focus:border-brand" />
          <span className="hidden shrink-0 text-xs text-muted sm:inline">Base v{baseVersionNumber}</span>
          <SaveStatus state={saveState} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => canExport && window.print()} disabled={!canExport} className="icon-command" title={canExport ? "Print preview" : "Upgrade to enable printing"} aria-label="Print preview"><Printer className="h-4 w-4" /></button>
          <button type="button" onClick={discardDraft} className="icon-command" title="Discard draft" aria-label="Discard draft"><Undo2 className="h-4 w-4" /></button>
          <button type="button" onClick={() => exportResume("pdf")} disabled={busy || !canExport} className="inline-flex h-9 items-center gap-2 rounded-lg border border-ui px-3 text-xs font-medium transition-colors hover:bg-surface-hover" title={canExport ? "Download PDF" : "Upgrade to enable downloads"}><Download className="h-4 w-4" /><span className="hidden sm:inline">PDF</span></button>
          <button type="button" onClick={saveNow} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-ui px-3 text-xs font-medium transition-colors hover:bg-surface-hover"><Save className="h-4 w-4" /><span className="hidden sm:inline">Save</span></button>
          <button type="button" onClick={publishVersion} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-medium text-white transition-colors hover:bg-brand-strong"><FileClock className="h-4 w-4" /><span className="hidden sm:inline">Create version</span><span className="sm:hidden">Version</span></button>
        </div>
      </div>
      {message && <p role={saveState === "error" ? "alert" : "status"} className={`mt-3 rounded-lg border px-3 py-2 text-xs ${saveState === "error" ? "border-danger/30 bg-danger/10 text-danger-light" : "border-ui bg-surface text-muted"}`}>{message}</p>}

      <nav className="mt-4 grid grid-cols-3 border-y border-ui xl:hidden" aria-label="Builder workspace views">
        {MOBILE_SURFACES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setMobileSurface(id)} aria-pressed={mobileSurface === id} className={`flex h-11 items-center justify-center gap-2 border-b-2 text-xs font-medium transition-colors ${mobileSurface === id ? "border-brand text-brand-light" : "border-transparent text-muted hover:text-foreground"}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </nav>

      <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[250px_minmax(520px,1fr)_310px]">
        <aside className={`${mobileSurface === "outline" ? "block" : "hidden"} min-w-0 xl:block xl:max-h-[calc(100vh-150px)] xl:overflow-y-auto xl:border-r xl:border-ui xl:pr-4`} aria-label="Resume outline">
          <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Outline</h2><span className="text-[10px] text-foreground/35">{sections.length} sections</span></div>
          <div className="mt-3 space-y-1">
            {sections.map((section, index) => <div key={section.key} draggable onDragStart={() => setDraggedSection(section.key)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (!draggedSection || draggedSection === section.key) return; const source = sections.findIndex((item) => item.key === draggedSection); const target = sections.findIndex((item) => item.key === section.key); const next = [...sections]; const [moved] = next.splice(source, 1); next.splice(target, 0, moved); updateSections(next, "Section order updated."); setDraggedSection(null); }} className="rounded-md border border-white/10 bg-white/[0.02] p-2">
              <div className="flex items-center gap-1"><GripVertical className="h-3.5 w-3.5 cursor-grab text-foreground/30" /><button type="button" onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(section.key)) next.delete(section.key); else next.add(section.key); return next; })} className="icon-command h-7 w-7" aria-label={`${collapsed.has(section.key) ? "Expand" : "Collapse"} ${section.heading}`}>{collapsed.has(section.key) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</button><button type="button" onClick={() => renameSection(section)} className="min-w-0 flex-1 truncate text-left text-xs font-medium">{section.heading}</button><span className="text-[9px] text-foreground/30">{index + 1}</span></div>
              {!collapsed.has(section.key) && <><p className="mt-1 line-clamp-2 pl-9 text-[10px] leading-4 text-foreground/35">{section.markdown.replace(/^##\s+.+/m, "").replace(/[#*_`-]/g, " ").replace(/\s+/g, " ").trim() || "Empty section"}</p><div className="mt-2 flex justify-end gap-1"><button type="button" onClick={() => moveSection(section.key, -1)} disabled={index === 0} className="icon-command h-7 w-7" aria-label={`Move ${section.heading} up`}><MoveUp className="h-3.5 w-3.5" /></button><button type="button" onClick={() => moveSection(section.key, 1)} disabled={index === sections.length - 1} className="icon-command h-7 w-7" aria-label={`Move ${section.heading} down`}><MoveDown className="h-3.5 w-3.5" /></button><button type="button" onClick={() => duplicateSection(section)} className="icon-command h-7 w-7" aria-label={`Duplicate ${section.heading}`}><Copy className="h-3.5 w-3.5" /></button><button type="button" onClick={() => hideSection(section)} className="icon-command h-7 w-7" aria-label={`Hide ${section.heading}`}><EyeOff className="h-3.5 w-3.5" /></button><button type="button" onClick={() => removeSection(section)} className="icon-command h-7 w-7 text-rose-300" aria-label={`Delete ${section.heading}`}><Trash2 className="h-3.5 w-3.5" /></button></div></>}
            </div>)}
          </div>
          <div className="mt-3 flex gap-2"><select value={addSection} onChange={(event) => setAddSection(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-white/10 bg-background px-2 text-xs">{SECTION_TYPES.map((section) => <option key={section}>{section}</option>)}</select><button type="button" onClick={addNewSection} className="icon-command" aria-label="Add section"><Plus className="h-4 w-4" /></button></div>
          {Object.keys(hiddenSections).length > 0 && <div className="mt-5 border-t border-white/10 pt-4"><h3 className="text-xs font-medium text-foreground/50">Hidden</h3>{Object.entries(hiddenSections).map(([key, content]) => <button type="button" key={key} onClick={() => showSection(key)} className="mt-2 flex w-full items-center justify-between rounded-md border border-white/10 px-2 py-2 text-left text-xs"><span className="truncate">{content.match(/^##\s+(.+)$/m)?.[1] ?? key}</span><Plus className="h-3.5 w-3.5" /></button>)}</div>}
        </aside>

        <main className={`${mobileSurface === "document" ? "block" : "hidden"} min-w-0 xl:block`} aria-label="Resume canvas"><div className="mb-3 flex items-center justify-between gap-3"><div className="flex items-center gap-1 rounded-lg border border-ui bg-control p-1"><button type="button" onClick={() => setZoom("fit")} aria-pressed={zoom === "fit"} className={`rounded-md px-3 py-1.5 text-xs ${zoom === "fit" ? "bg-surface-raised text-foreground" : "text-muted"}`}>Fit</button><button type="button" onClick={() => setZoom("100")} aria-pressed={zoom === "100"} className={`rounded-md px-3 py-1.5 text-xs ${zoom === "100" ? "bg-surface-raised text-foreground" : "text-muted"}`}>100%</button></div><span className="text-xs text-muted">{wordCount.toLocaleString()} words | {sections.length} sections | {canExport ? "Editable" : "Preview"}</span></div><div className="relative" onCopy={(event) => { if (!canExport) event.preventDefault(); }}><DocumentEditor markdown={markdown} onChange={setMarkdown} jdText="" canAi={canAi} onError={setMessage} revision={revision} density={settings.density} font={settings.font} bulletStyle={settings.bulletStyle} margin={settings.margin} lineHeight={settings.lineHeight} headingCase={settings.headingCase} headingStyle={settings.headingStyle} rulePosition={settings.rulePosition} canvasZoom={zoom} accentColor={settings.accentColor} aiPreset={aiPreset} />{!canExport && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"><span className="rotate-[-24deg] select-none whitespace-nowrap text-4xl font-semibold text-black/10 sm:text-6xl">TALENT LAUNCH PREVIEW</span></div>}</div></main>

        <aside className={`${mobileSurface === "tools" ? "block" : "hidden"} min-w-0 xl:block xl:max-h-[calc(100vh-150px)] xl:overflow-y-auto xl:border-l xl:border-ui xl:pl-4`} aria-label="Resume tools">
          <div className="grid grid-cols-4 border-b border-ui" aria-label="Resume tool panels">{INSPECTOR_PANELS.map(({ id, label, icon: Icon }) => <button type="button" key={id} onClick={() => setActivePanel(id)} aria-label={label} aria-pressed={activePanel === id} className={`flex h-12 min-w-0 flex-col items-center justify-center gap-1 border-b-2 text-[10px] font-medium transition-colors ${activePanel === id ? "border-brand text-brand-light" : "border-transparent text-muted hover:text-foreground"}`}><Icon className="h-4 w-4" aria-hidden="true" /><span>{label}</span></button>)}</div>
          {activePanel === "design" && <DesignPanel settings={settings} setSettings={setSettings} onTemplate={applyTemplate} />}
          {activePanel === "ai" && <div className="py-4"><h2 className="text-sm font-semibold">AI actions</h2><div className="mt-3 grid gap-2">{AI_PRESETS.map((preset) => <button type="button" key={preset.label} onClick={() => setAiPreset(preset)} aria-pressed={aiPreset.label === preset.label} className={`rounded-md border px-3 py-2 text-left text-xs ${aiPreset.label === preset.label ? "border-brand bg-brand/10 text-brand-light" : "border-white/10 text-foreground/55"}`}>{preset.label}</button>)}</div>{!canAi && <Link href="/dashboard/billing" className="mt-4 block text-xs text-brand-light">Enable AI optimization</Link>}<div className="mt-5 border-t border-white/10 pt-4"><div className="flex items-center justify-between gap-2"><h3 className="text-xs font-medium">Profile sync suggestions</h3><Link href="/dashboard/career" className="text-[10px] text-brand-light">Review</Link></div><div className="mt-2 divide-y divide-white/10">{initialState.profileSuggestions.slice(0, 6).map((suggestion) => <div key={suggestion.id} className="py-3"><div className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${suggestion.status === "approved" ? "bg-emerald-400" : "bg-amber-300"}`} /><p className="text-xs font-medium">{suggestion.whatChanged}</p></div><p className="mt-1 text-[10px] leading-4 text-foreground/45">{suggestion.why}</p><p className="mt-1 text-[10px] text-foreground/35">{Math.round(suggestion.confidence * 100)}% confidence | {suggestion.status}</p></div>)}{!initialState.profileSuggestions.length && <p className="py-3 text-[10px] text-foreground/35">No current Resume merge suggestions.</p>}</div></div></div>}
          {activePanel === "variants" && <div className="py-4"><h2 className="text-sm font-semibold">Resume variants</h2><input value={variantName} onChange={(event) => setVariantName(event.target.value)} maxLength={100} className="mt-3 h-9 w-full rounded-md border border-white/10 bg-background px-3 text-xs" /><select value={variantType} onChange={(event) => setVariantType(event.target.value)} className="mt-2 h-9 w-full rounded-md border border-white/10 bg-background px-3 text-xs">{["master", "frontend", "backend", "ai", "internship", "research", "custom"].map((type) => <option key={type}>{type}</option>)}</select><button type="button" onClick={createVariant} disabled={busy} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-brand text-xs font-medium text-white"><FilePlus2 className="h-4 w-4" />Create variant</button><div className="mt-4 space-y-2">{variants.map((variant) => <div key={variant.id} className="rounded-md border border-white/10 p-3"><p className="truncate text-xs font-medium">{variant.name}</p><p className="mt-1 text-[10px] text-foreground/35">{variant.type} | {new Date(variant.updatedAt).toLocaleDateString()}</p><div className="mt-2 flex gap-1"><button type="button" onClick={() => inspectVariant(variant.id)} className="rounded border border-white/10 px-2 py-1 text-[10px]">Compare</button><button type="button" onClick={() => restoreVariant(variant.id)} className="rounded border border-white/10 px-2 py-1 text-[10px]">Merge</button><button type="button" onClick={() => archiveVariant(variant.id)} className="icon-command h-7 w-7" aria-label={`Archive ${variant.name}`}><Archive className="h-3.5 w-3.5" /></button></div></div>)}{!variants.length && <p className="text-xs text-foreground/35">No variants yet.</p>}</div>{variantDetail && <VariantComparison detail={variantDetail} onClose={() => setVariantDetail(null)} />}</div>}
          {activePanel === "history" && <div className="py-4"><h2 className="text-sm font-semibold">Version timeline</h2><div className="mt-3 space-y-2">{versions.map((version) => <div key={version.id} className="rounded-md border border-white/10 p-3"><div className="flex items-center justify-between"><p className="text-xs font-medium">Version {version.versionNumber}</p>{version.id === baseVersionId && <span className="text-[9px] uppercase text-emerald-300">Current</span>}</div><p className="mt-1 text-[10px] text-foreground/35">{version.creationReason.replaceAll("_", " ")} | {new Date(version.readyAt ?? version.createdAt).toLocaleString()}</p>{version.id !== baseVersionId && <button type="button" onClick={() => restoreVersion(version.id)} className="mt-2 rounded border border-white/10 px-2 py-1 text-[10px]">Restore as new version</button>}</div>)}</div></div>}
        </aside>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4"><span className="mr-2 text-xs text-foreground/40">Export</span>{(["pdf", "docx", "md", "json", "txt"] as const).map((format) => <button type="button" key={format} onClick={() => exportResume(format)} disabled={busy || !canExport} className="inline-flex h-9 items-center gap-2 rounded-md border border-white/10 px-3 text-xs uppercase"><Download className="h-3.5 w-3.5" />{format}</button>)}{!canExport && <Link href="/dashboard/billing" className="ml-auto text-xs text-brand-light">Unlock downloads</Link>}</div>
    </div>
  );
}

function SaveStatus({ state }: { state: "saved" | "saving" | "unsaved" | "error" }) {
  const label = state === "saved" ? "Saved" : state === "saving" ? "Saving" : state === "unsaved" ? "Unsaved changes" : "Save failed";
  const Icon = state === "saved" ? CheckCircle2 : state === "saving" ? LoaderCircle : state === "error" ? CircleAlert : Save;
  return (
    <span role="status" aria-live="polite" aria-label={label} title={label} data-save-state={state} className={`flex shrink-0 items-center gap-1.5 text-xs ${state === "saved" ? "text-success-light" : state === "error" ? "text-danger-light" : "text-muted"}`}>
      <Icon className={`h-3.5 w-3.5 ${state === "saving" ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
      <span className="hidden md:inline" aria-hidden="true">{label}</span>
    </span>
  );
}

function DesignPanel({ settings, setSettings, onTemplate }: { settings: ResumeBuilderSettings; setSettings: (settings: ResumeBuilderSettings) => void; onTemplate: (id: ResumeBuilderSettings["templateId"]) => void }) {
  const update = <K extends keyof ResumeBuilderSettings>(key: K, value: ResumeBuilderSettings[K]) => setSettings({ ...settings, [key]: value });
  return (
    <div className="py-4">
      <h2 className="text-sm font-semibold">Templates</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {RESUME_TEMPLATES.map((template) => (
          <button type="button" key={template.templateId} onClick={() => onTemplate(template.templateId)} aria-pressed={settings.templateId === template.templateId} title={template.description} className={`min-w-0 rounded-lg border p-2 text-left transition-colors ${settings.templateId === template.templateId ? "border-brand bg-brand/10" : "border-ui bg-control hover:border-ui-strong"}`}>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="flex aspect-[0.77] w-10 shrink-0 flex-col bg-white p-1 shadow-sm">
                <span className="mx-auto h-0.5 w-4" style={{ backgroundColor: template.accent }} />
                <span className="mt-1 h-px w-full bg-slate-300" />
                <span className="mt-1 h-px w-4/5 bg-slate-200" />
                <span className="mt-1.5 h-0.5 w-full" style={{ backgroundColor: template.accent }} />
                <span className="mt-1 h-px w-full bg-slate-200" />
                <span className="mt-1 h-px w-3/4 bg-slate-200" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium">{template.label}</span>
                <span className="mt-1 block truncate text-[11px] text-muted">{template.group}</span>
              </span>
            </span>
          </button>
        ))}
      </div>
      <h3 className="mt-5 text-xs font-medium text-foreground/55">Style</h3>
      <div className="mt-3 grid gap-3">
        <Field label="Font"><select value={settings.font} onChange={(event) => update("font", event.target.value as ResumeBuilderSettings["font"])} className="property-input"><option value="droid">Droid Sans</option><option value="roboto">Roboto</option><option value="verdanaSans">Verdana</option><option value="verdanaSerif">Serif</option></select></Field>
        <Field label="Density"><select value={settings.density} onChange={(event) => update("density", event.target.value as ResumeBuilderSettings["density"])} className="property-input"><option value="compact">Compact</option><option value="comfortable">Balanced</option><option value="spacious">Spacious</option></select></Field>
        <Field label="Margins"><select value={settings.margin} onChange={(event) => update("margin", event.target.value as ResumeBuilderSettings["margin"])} className="property-input"><option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option></select></Field>
        <Field label="Spacing"><select value={settings.lineHeight} onChange={(event) => update("lineHeight", event.target.value as ResumeBuilderSettings["lineHeight"])} className="property-input"><option value="tight">Tight</option><option value="normal">Normal</option><option value="relaxed">Relaxed</option></select></Field>
        <Field label="Bullets"><select value={settings.bulletStyle} onChange={(event) => update("bulletStyle", event.target.value as ResumeBuilderSettings["bulletStyle"])} className="property-input"><option value="dot">Dot</option><option value="dash">Dash</option><option value="square">Square</option><option value="circle">Circle</option><option value="decimal">Decimal</option></select></Field>
        <Field label="Sections"><select value={settings.headingStyle} onChange={(event) => update("headingStyle", event.target.value as ResumeBuilderSettings["headingStyle"])} className="property-input"><option value="ruled">Ruled</option><option value="shaded">Shaded</option></select></Field>
        <Field label="Heading"><select value={settings.headingCase} onChange={(event) => update("headingCase", event.target.value as ResumeBuilderSettings["headingCase"])} className="property-input"><option value="normal">Title case</option><option value="uppercase">Uppercase</option></select></Field>
        <Field label="Divider"><select value={settings.rulePosition} onChange={(event) => update("rulePosition", event.target.value as ResumeBuilderSettings["rulePosition"])} className="property-input"><option value="below">Below</option><option value="above">Above</option></select></Field>
        <Field label="Accent"><input type="color" value={settings.accentColor ?? "#1a5aa8"} onChange={(event) => update("accentColor", event.target.value)} className="h-8 w-12 cursor-pointer border-0 bg-transparent" /></Field>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid grid-cols-[75px_1fr] items-center gap-2 text-xs text-muted"><span>{label}</span>{children}</label>; }

function VariantComparison({ detail, onClose }: { detail: Record<string, unknown>; onClose: () => void }) {
  const comparison = detail.comparison && typeof detail.comparison === "object" ? detail.comparison as Record<string, unknown> : {};
  const values = [...(Array.isArray(comparison.changedSections) ? comparison.changedSections : []), ...(Array.isArray(comparison.addedSections) ? comparison.addedSections : []), ...(Array.isArray(comparison.removedSections) ? comparison.removedSections : [])];
  return <div className="mt-4 border-t border-white/10 pt-3"><div className="flex items-center justify-between"><p className="text-xs font-medium">Comparison</p><button type="button" onClick={onClose} className="text-[10px] text-foreground/40">Close</button></div><p className="mt-2 text-[10px] leading-4 text-foreground/45">{comparison.changedHeader ? "Header changed. " : ""}{comparison.reordered ? "Sections reordered. " : ""}{values.length ? `${values.join(", ")} changed.` : "No content differences."}</p></div>;
}
