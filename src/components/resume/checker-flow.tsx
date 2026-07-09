"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileText,
  Filter,
  History,
  LayoutTemplate,
  PencilLine,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import type { CategoryReport, CheckResult, ReportAction, ResumeReport } from "@/lib/resume-checker";
import {
  applyLocalCheckerFix,
  filterMarkdownSections,
  findBlockForEvidence,
  getMarkdownSections,
  replaceResumeEvidenceText,
  resumeTextToMarkdown,
} from "@/lib/resume-checker-builder";
import { ScoreGauge } from "@/components/score-gauge";
import { DocumentEditor } from "./document-editor";
import {
  DEFAULT_BUILDER_SETTINGS,
  RESUME_TEMPLATES,
  normalizeBuilderSettings,
  type EditorBulletStyle,
  type EditorDensity,
  type EditorFont,
  type EditorHeadingCase,
  type EditorHeadingStyle,
  type EditorLineHeight,
  type EditorMargin,
  type EditorRulePosition,
  type ResumeBuilderSettings,
  type ResumePdfTemplate,
  type ResumeTemplateConfig,
} from "@/lib/resume-templates";

type Status = "idle" | "loading" | "done" | "error";

type CheckerHistoryItem = {
  id: string;
  originalName: string | null;
  overallScore: number | null;
  createdAt: string;
  updatedAt: string;
  reportPdfUrl: string | null;
  hasReportPdf: boolean;
  report: ResumeReport | null;
  resumeText: string;
  builderMarkdown: string;
  builderSettings: ResumeBuilderSettings;
};

type CheckerPersistenceStatus = {
  available: boolean;
  warning: string | null;
};

const DEFAULT_PERSISTENCE: CheckerPersistenceStatus = {
  available: true,
  warning: null,
};

export function CheckerFlow({ persistence = DEFAULT_PERSISTENCE }: { persistence?: CheckerPersistenceStatus }) {
  const [file, setFile] = useState<File | null>(null);
  const [linkedin, setLinkedin] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [report, setReport] = useState<ResumeReport | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [builderMarkdown, setBuilderMarkdown] = useState("");
  const [reportId, setReportId] = useState<string | null>(null);
  const [originalName, setOriginalName] = useState<string | null>(null);
  const [builderSettings, setBuilderSettings] = useState<ResumeBuilderSettings>(DEFAULT_BUILDER_SETTINGS);
  const [history, setHistory] = useState<CheckerHistoryItem[]>([]);
  const [historyAvailable, setHistoryAvailable] = useState(persistence.available);
  const [historyWarning, setHistoryWarning] = useState(persistence.warning ?? "");
  const [note, setNote] = useState<string | undefined>();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const liInputRef = useRef<HTMLInputElement>(null);

  const MAX_FILE_BYTES = 5 * 1024 * 1024;

  async function loadHistory() {
    try {
      const res = await fetch("/api/resume/check/history");
      if (!res.ok) return;
      const data = await res.json();
      setHistory(Array.isArray(data.reports) ? data.reports : []);
      if (typeof data.historyAvailable === "boolean") setHistoryAvailable(data.historyAvailable);
      if ("historyWarning" in data) {
        setHistoryWarning(typeof data.historyWarning === "string" ? data.historyWarning : "");
      }
    } catch {
      // History is optional in local/dev mode.
    }
  }

  useEffect(() => {
    const id = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(id);
  }, []);

  function openHistoryItem(item: CheckerHistoryItem) {
    if (!item.report) return;
    setReport(item.report);
    setResumeText(item.resumeText);
    setBuilderMarkdown(item.builderMarkdown || resumeTextToMarkdown(item.resumeText));
    setBuilderSettings(normalizeBuilderSettings(item.builderSettings));
    setReportId(item.id);
    setOriginalName(item.originalName);
    setNote(undefined);
    setStatus("done");
  }

  function pickFile(f: File | null) {
    if (f && f.size > MAX_FILE_BYTES) {
      setError("That file is over 5 MB — export a smaller PDF/DOCX.");
      setStatus("error");
      return;
    }
    setError("");
    if (status === "error") setStatus("idle");
    setFile(f);
  }

  async function runCheck() {
    if (!file) return;
    setStatus("loading");
    setError("");
    const fd = new FormData();
    fd.append("resume", file);
    if (linkedin) fd.append("linkedin", linkedin);
    try {
      const res = await fetch("/api/resume/check", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        setStatus("error");
        return;
      }
      setReport(data.report);
      setResumeText(data.resumeText ?? "");
      setBuilderMarkdown(data.builderMarkdown ?? resumeTextToMarkdown(data.resumeText ?? ""));
      setBuilderSettings(normalizeBuilderSettings(data.builderSettings));
      setReportId(typeof data.reportId === "string" ? data.reportId : null);
      if (typeof data.historyAvailable === "boolean") setHistoryAvailable(data.historyAvailable);
      if ("historyWarning" in data) {
        setHistoryWarning(typeof data.historyWarning === "string" ? data.historyWarning : "");
      }
      setOriginalName(file.name);
      setNote(data.redFlagsNote);
      setStatus("done");
      void loadHistory();
    } catch {
      setError("Network error — please try again.");
      setStatus("error");
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runCheck();
  }

  if (status === "done" && report) {
    return (
      <Report
        key={reportId ?? report.generatedAt}
        report={report}
        note={note}
        onReset={() => {
          setStatus("idle");
          setReport(null);
          setResumeText("");
          setBuilderMarkdown("");
          setBuilderSettings(DEFAULT_BUILDER_SETTINGS);
          setReportId(null);
          setOriginalName(null);
          setFile(null);
          setLinkedin(null);
          setNote(undefined);
          void loadHistory();
        }}
        resumeText={resumeText}
        initialMarkdown={builderMarkdown}
        initialBuilderSettings={builderSettings}
        reportId={reportId}
        originalName={originalName}
        onSaved={loadHistory}
        historyAvailable={historyAvailable}
        historyWarning={historyWarning}
      />
    );
  }

  return (
    <div className="space-y-8">
    <form onSubmit={onSubmit} className="space-y-6">
      <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">Your resume</label>
        <div
          data-testid="checker-upload-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) pickFile(f);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
            dragging ? "border-brand bg-brand/5" : "border-white/15 hover:border-white/25"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            data-testid="checker-resume-input"
            accept=".pdf,.docx,.txt,text/plain"
            className="hidden"
            onInput={(e) => pickFile(e.currentTarget.files?.[0] ?? null)}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <p className="text-sm">
              <span className="font-medium text-brand-light">{file.name}</span>
              <span className="text-foreground/40"> · click to replace</span>
            </p>
          ) : (
            <>
              <p className="text-sm text-foreground/70">Drop your resume here, or click to upload</p>
              <p className="mt-1 text-xs text-foreground/40">PDF, DOCX, or TXT · max 5 MB</p>
            </>
          )}
        </div>
      </div>

      {/* Optional LinkedIn cross-check */}
      <div>
        <label className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground/70">
          LinkedIn profile PDF
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-foreground/40">
            Optional
          </span>
        </label>
        <p className="mb-2 text-xs text-foreground/40">
          Add it for a resume ↔ LinkedIn compatibility check — recruiters cross-reference both.
          Export via LinkedIn: <span className="text-foreground/60">Profile → More → Save to PDF</span>.
        </p>
        <input
          ref={liInputRef}
          type="file"
          data-testid="checker-linkedin-input"
          accept=".pdf"
          className="hidden"
          onChange={(e) => setLinkedin(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => liInputRef.current?.click()}
          className="rounded-xl border border-dashed border-white/15 px-4 py-2.5 text-sm text-foreground/60 hover:border-white/25"
        >
          {linkedin ? (
            <span className="text-brand-light">{linkedin.name}</span>
          ) : (
            "+ Add LinkedIn PDF"
          )}
        </button>
        {linkedin && (
          <button
            type="button"
            onClick={() => setLinkedin(null)}
            className="ml-2 text-xs text-foreground/40 hover:text-foreground/70"
          >
            remove
          </button>
        )}
      </div>

      {error && status === "error" && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          void runCheck();
        }}
        disabled={!file || status === "loading"}
        className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status === "loading" ? "Running checks…" : "Check my resume"}
      </button>
    </form>
    <HistoryPanel
      reports={history}
      onOpen={openHistoryItem}
      available={historyAvailable}
      warning={historyWarning}
    />
    </div>
  );
}

// ── Report view ──────────────────────────────────────────────────────

const STATUS_ICON: Record<CheckResult["status"], { glyph: string; cls: string }> = {
  pass: { glyph: "✓", cls: "text-emerald-300" },
  warning: { glyph: "⚠", cls: "text-amber-300" },
  fail: { glyph: "✗", cls: "text-rose-400" },
  info: { glyph: "ℹ", cls: "text-foreground/40" },
};

function scoreTone(score: number): string {
  return score >= 80 ? "text-emerald-300" : score >= 55 ? "text-amber-300" : "text-rose-400";
}

async function downloadBlob(res: Response, filename: string) {
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function HistoryPanel({
  reports,
  onOpen,
  available,
  warning,
}: {
  reports: CheckerHistoryItem[];
  onOpen: (item: CheckerHistoryItem) => void;
  available: boolean;
  warning: string;
}) {
  if (!available) {
    return (
      <section className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-amber-200/90">
          <History className="h-4 w-4" />
          Recent checker reports
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-amber-100/75">
          {warning || "Saved checker history is temporarily unavailable."}
        </p>
      </section>
    );
  }
  if (reports.length === 0) return null;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider">
          <History className="h-4 w-4 text-brand-light" />
          Recent checker reports
        </h2>
        <span className="text-xs text-foreground/40">{reports.length} saved</span>
      </div>
      <div className="mt-4 divide-y divide-white/5">
        {reports.slice(0, 6).map((item) => (
          <div key={item.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-foreground/85">{item.originalName || "Resume checker report"}</p>
              <p className="mt-1 text-xs text-foreground/40">
                {item.overallScore ?? "--"}% score - updated {new Date(item.updatedAt).toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {item.reportPdfUrl && (
                <a
                  href={item.reportPdfUrl}
                  className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-foreground/70 hover:bg-white/5"
                >
                  PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => onOpen(item)}
                disabled={!item.report}
                className="rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reopen
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Report({
  report,
  note,
  onReset,
  resumeText,
  initialMarkdown,
  initialBuilderSettings,
  reportId,
  originalName,
  onSaved,
  historyAvailable,
  historyWarning,
}: {
  report: ResumeReport;
  note?: string;
  onReset: () => void;
  resumeText: string;
  initialMarkdown: string;
  initialBuilderSettings: ResumeBuilderSettings;
  reportId: string | null;
  originalName: string | null;
  onSaved: () => void | Promise<void>;
  historyAvailable: boolean;
  historyWarning: string;
}) {
  const active = report.categories.filter((c) => c.checks.length > 0);
  const initialSettings = normalizeBuilderSettings(initialBuilderSettings);
  const [builderMarkdown, setBuilderMarkdown] = useState(initialMarkdown || resumeTextToMarkdown(resumeText));
  const [editorRevision, setEditorRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);
  const [resumeExporting, setResumeExporting] = useState(false);
  const [density, setDensity] = useState<EditorDensity>(initialSettings.density);
  const [font, setFont] = useState<EditorFont>(initialSettings.font);
  const [bulletStyle, setBulletStyle] = useState<EditorBulletStyle>(initialSettings.bulletStyle);
  const [margin, setMargin] = useState<EditorMargin>(initialSettings.margin);
  const [lineHeight, setLineHeight] = useState<EditorLineHeight>(initialSettings.lineHeight);
  const [headingCase, setHeadingCase] = useState<EditorHeadingCase>(initialSettings.headingCase);
  const [headingStyle, setHeadingStyle] = useState<EditorHeadingStyle>(initialSettings.headingStyle);
  const [rulePosition, setRulePosition] = useState<EditorRulePosition>(initialSettings.rulePosition);
  const [pdfTemplate, setPdfTemplate] = useState<ResumePdfTemplate>(initialSettings.pdfTemplate);
  const [selectedPreset, setSelectedPreset] = useState(initialSettings.templateId);
  const [hiddenSections, setHiddenSections] = useState<string[]>([]);
  const [severityFilter, setSeverityFilter] = useState<"all" | CheckResult["status"]>("all");

  const visibleMarkdown = filterMarkdownSections(builderMarkdown, hiddenSections);
  const filteredCategories = useMemo(
    () =>
      active
        .map((cat) => ({
          ...cat,
          checks: severityFilter === "all" ? cat.checks : cat.checks.filter((check) => check.status === severityFilter),
        }))
        .filter((cat) => cat.checks.length > 0),
    [active, severityFilter],
  );
  const builderSettings: ResumeBuilderSettings = {
    templateId: selectedPreset,
    pdfTemplate,
    density,
    font,
    bulletStyle,
    margin,
    lineHeight,
    headingCase,
    headingStyle,
    rulePosition,
  };

  function updateMarkdown(next: string, msg?: string) {
    setBuilderMarkdown(next);
    setEditorRevision((value) => value + 1);
    if (msg) setMessage(msg);
  }

  function applyFix(evidence: string, checkId?: string, fix?: string) {
    const result = applyLocalCheckerFix(builderMarkdown, { evidence, checkId, fix });
    if (result.changed) updateMarkdown(result.markdown, result.message);
    else setMessage(result.message);
  }

  function applyBuilderPreset(preset: ResumeTemplateConfig) {
    setSelectedPreset(preset.templateId);
    setDensity(preset.density);
    setFont(preset.font);
    setBulletStyle(preset.bulletStyle);
    setMargin(preset.margin);
    setLineHeight(preset.lineHeight);
    setHeadingCase(preset.headingCase);
    setHeadingStyle(preset.headingStyle);
    setRulePosition(preset.rulePosition);
    setPdfTemplate(preset.pdfTemplate);
    setMessage(`${preset.label} layout applied.`);
  }

  async function rewriteWithAi(evidence: string) {
    const block = findBlockForEvidence(builderMarkdown, evidence);
    if (!block) {
      setMessage("No exact matching line found. Copy the fix and edit it manually.");
      return;
    }
    setMessage("");
    try {
      const res = await fetch("/api/resume/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: block.text,
          kind: block.type === "heading" ? "heading" : block.type === "bullet" ? "bullet" : "para",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "AI rewrite needs a paid optimize plan.");
        return;
      }
      const result = replaceResumeEvidenceText(builderMarkdown, evidence, data.improved);
      if (result.changed) updateMarkdown(result.markdown, "AI rewrote one matching line.");
      else setMessage(result.message);
    } catch {
      setMessage("Network error while rewriting that line.");
    }
  }

  async function saveDraft() {
    if (!reportId || !historyAvailable) {
      setMessage(historyWarning || "This report was not saved yet. Run the checker again after history storage is ready.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/resume/check/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, builderMarkdown, builderSettings }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "Could not save the draft.");
        return;
      }
      setMessage("Draft saved to checker history.");
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function downloadReportPdf() {
    setExportingReport(true);
    setMessage("");
    try {
      const res = await fetch("/api/resume/check/export-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: reportId ?? undefined, report, filename: "resume-checker-report" }),
      });
      if (!res.ok) {
        setMessage("Report PDF export failed.");
        return;
      }
      await downloadBlob(res, "resume-checker-report.pdf");
      await onSaved();
    } finally {
      setExportingReport(false);
    }
  }

  async function downloadResumePdf() {
    setResumeExporting(true);
    setMessage("");
    try {
      const res = await fetch(`/api/resume/export?format=pdf&template=${pdfTemplate}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown: visibleMarkdown,
          filename: "fixed-resume",
          options: {
            templateId: selectedPreset,
            density,
            font,
            bulletStyle,
            margin,
            lineHeight,
            headingCase,
            headingStyle,
            rulePosition,
          },
        }),
      });
      const data = res.ok ? null : await res.json().catch(() => null);
      if (!res.ok) {
        setMessage(data?.error ?? "Resume PDF export failed.");
        return;
      }
      await downloadBlob(res, "fixed-resume.pdf");
    } finally {
      setResumeExporting(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="checker-workbench">
      {/* Score header */}
      <div className="flex flex-col items-center gap-6 rounded-[22px] border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(61,129,227,0.16),rgba(255,255,255,0.025)_42%,rgba(255,255,255,0.02))] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.22)] sm:flex-row">
        <ScoreGauge value={report.overallScore} />
        <div className="flex-1 text-center sm:text-left">
          <p className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-foreground/45">
            <ClipboardCheck className="h-4 w-4 text-brand-light" />
            Resume enhancement workbench
          </p>
          <h2 className="mt-1 text-2xl font-semibold">
            {report.summary.headline}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-foreground/55">{report.summary.narrative}</p>
          {originalName && <p className="mt-1 text-xs text-foreground/35">{originalName}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {active.map((c) => (
              <a
                key={c.id}
                href={`#cat-${c.id}`}
                className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-foreground/70 hover:border-white/25"
              >
                {c.name} <span className={`ml-1 tabular-nums ${scoreTone(c.score)}`}>{c.score}%</span>
              </a>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <button
            onClick={downloadReportPdf}
            disabled={exportingReport}
            data-testid="checker-export-report"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            {exportingReport ? "Exporting..." : "Export report PDF"}
          </button>
          <button
            onClick={onReset}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
          >
            <RotateCcw className="h-4 w-4" />
            Check another
          </button>
          {reportId ? (
            <span className="text-[11px] text-foreground/35">Saved report</span>
          ) : (
            <span className="text-[11px] text-amber-300/70">Session only</span>
          )}
        </div>
      </div>

      {note && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-sm text-amber-300">
          {note}
        </p>
      )}

      {message && (
        <p className="rounded-lg border border-sky-400/25 bg-sky-400/[0.07] px-4 py-2.5 text-sm text-sky-200">
          {message}
        </p>
      )}

      {!historyAvailable && historyWarning && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-sm text-amber-200">
          {historyWarning}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <ReportScoreRail report={report} />
        <div className="space-y-5">
          <ReportStats report={report} />
          <PriorityPanel report={report} />
          <ScanSnapshot report={report} />

          <BuilderWorkspace
            report={report}
            markdown={builderMarkdown}
            visibleMarkdown={visibleMarkdown}
            reportId={reportId}
            density={density}
            font={font}
            bulletStyle={bulletStyle}
            margin={margin}
            lineHeight={lineHeight}
            headingCase={headingCase}
            headingStyle={headingStyle}
            rulePosition={rulePosition}
            pdfTemplate={pdfTemplate}
            selectedPreset={selectedPreset}
            hiddenSections={hiddenSections}
            saving={saving}
            resumeExporting={resumeExporting}
            historyAvailable={historyAvailable}
            historyWarning={historyWarning}
            onChange={setBuilderMarkdown}
            onSave={saveDraft}
            onDownloadResume={downloadResumePdf}
            onDensityChange={setDensity}
            onFontChange={setFont}
            onBulletStyleChange={setBulletStyle}
            onMarginChange={setMargin}
            onLineHeightChange={setLineHeight}
            onHeadingCaseChange={setHeadingCase}
            onHeadingStyleChange={setHeadingStyle}
            onRulePositionChange={setRulePosition}
            onPdfTemplateChange={setPdfTemplate}
            onApplyPreset={applyBuilderPreset}
            onHiddenSectionsChange={setHiddenSections}
            onRevisionNeeded={() => setEditorRevision((value) => value + 1)}
            editorRevision={editorRevision}
            onError={setMessage}
          />

          <ReportFilterBar value={severityFilter} onChange={setSeverityFilter} />

          {filteredCategories.map((cat) => (
            <CategorySection key={cat.id} cat={cat} onApplyFix={applyFix} onAiRewrite={rewriteWithAi} />
          ))}
          {filteredCategories.length === 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-6 text-sm text-foreground/55">
              No checks match this filter.
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 rounded-2xl border border-brand/30 bg-brand/10 p-6 text-center">
        <p className="text-sm text-foreground/80">
          Ready to fix these? Run <span className="font-semibold text-white">Resume match</span> with a job
          description and let the AI rewrite it — issues above get addressed automatically.
        </p>
        <Link
          href="/dashboard/resume"
          className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
        >
          Match &amp; optimize →
        </Link>
      </div>
    </div>
  );
}

function ReportStats({ report }: { report: ResumeReport }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatTile label="Checks run" value={report.summary.totalChecks.toString()} detail={`${report.summary.passedChecks} passed`} tone="text-foreground" />
      <StatTile label="Critical" value={report.summary.failedChecks.toString()} detail="fix before applying" tone="text-rose-300" />
      <StatTile label="Warnings" value={report.summary.warningChecks.toString()} detail="polish opportunities" tone="text-amber-300" />
      <StatTile label="ATS score" value={`${report.overallScore}%`} detail={report.summary.verdict.replace("_", " ")} tone={scoreTone(report.overallScore)} />
    </div>
  );
}

function ReportScoreRail({ report }: { report: ResumeReport }) {
  const active = report.categories.filter((c) => c.checks.length > 0);
  const issueCount = report.summary.failedChecks + report.summary.warningChecks;
  return (
    <aside className="self-start rounded-2xl border border-white/10 bg-white/[0.025] p-4 xl:sticky xl:top-24">
      <div className="rounded-xl border border-white/8 bg-black/10 p-4">
        <p className="text-xs uppercase tracking-wider text-foreground/35">Resume score</p>
        <p className={`mt-2 text-4xl font-semibold tabular-nums ${scoreTone(report.overallScore)}`}>
          {report.overallScore}
          <span className="text-base text-foreground/35">/100</span>
        </p>
        <p className="mt-2 text-xs leading-relaxed text-foreground/50">
          {issueCount} issue{issueCount === 1 ? "" : "s"} found across parsing, content, sections, and role fit.
        </p>
      </div>

      <nav className="mt-4 space-y-2" aria-label="Resume report sections">
        {active.map((cat) => (
          <a
            key={cat.id}
            href={`#cat-${cat.id}`}
            className="block rounded-lg border border-white/8 bg-black/10 p-3 transition-colors hover:border-white/18 hover:bg-white/[0.04]"
          >
            <span className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-foreground/75">{cat.name}</span>
              <span className={`font-semibold tabular-nums ${scoreTone(cat.score)}`}>{cat.score}%</span>
            </span>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10">
              <span
                className={`block h-full rounded-full ${
                  cat.score >= 80 ? "bg-emerald-400" : cat.score >= 55 ? "bg-amber-400" : "bg-rose-400"
                }`}
                style={{ width: `${Math.max(5, Math.min(100, cat.score))}%` }}
              />
            </span>
            <span className="mt-1.5 block text-[11px] text-foreground/38">
              {cat.issues} issue{cat.issues === 1 ? "" : "s"} - {cat.checks.length} checks
            </span>
          </a>
        ))}
      </nav>

      <div className="mt-4 rounded-xl border border-sky-400/15 bg-sky-400/[0.05] p-3">
        <p className="text-xs font-medium text-sky-100">Score model</p>
        <p className="mt-1 text-[11px] leading-relaxed text-sky-100/70">
          We score parseability first, then writing quality, evidence, keywords, and recruiter red flags.
        </p>
      </div>
    </aside>
  );
}

function StatTile({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-foreground/35">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-xs text-foreground/45">{detail}</p>
    </div>
  );
}

function PriorityPanel({ report }: { report: ResumeReport }) {
  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.85fr)]">
      <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wider">Priority fixes</h3>
          <span className="text-xs text-foreground/40">{report.summary.priorityActions.length} to review</span>
        </div>
        <div className="mt-4 space-y-3">
          {report.summary.priorityActions.length ? (
            report.summary.priorityActions.map((action) => <ActionRow key={action.id} action={action} />)
          ) : (
            <p className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] px-4 py-3 text-sm text-emerald-200">
              No priority fixes. Keep tailoring the resume to each role.
            </p>
          )}
        </div>
      </div>
      <div className="space-y-4">
        <InsightBox title="Quick wins" actions={report.summary.quickWins} empty="No small cleanup items found." />
        <InsightBox title="Strengths" actions={report.summary.strengths} empty="Strengths appear as checks pass." />
      </div>
    </section>
  );
}

function ActionRow({ action }: { action: ReportAction }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/10 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={action.status} />
        <p className="text-sm font-medium">{action.title}</p>
        <span className="text-xs text-foreground/35">{action.category}</span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-foreground/55">{action.detail}</p>
      {action.fix && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
          <p className="text-xs leading-relaxed text-foreground/75">
            <span className="font-semibold text-emerald-300">Fix: </span>
            {action.fix}
          </p>
          <CopyButton value={action.fix} />
        </div>
      )}
    </div>
  );
}

function InsightBox({ title, actions, empty }: { title: string; actions: ReportAction[]; empty: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
      <h3 className="text-sm font-semibold uppercase tracking-wider">{title}</h3>
      <div className="mt-3 space-y-2">
        {actions.length ? (
          actions.slice(0, 4).map((action) => (
            <div key={action.id} className="rounded-lg border border-white/8 bg-black/10 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-foreground/80">{action.title}</p>
                <StatusBadge status={action.status} compact />
              </div>
              <p className="mt-1 text-xs text-foreground/45">{action.detail}</p>
            </div>
          ))
        ) : (
          <p className="text-xs text-foreground/45">{empty}</p>
        )}
      </div>
    </div>
  );
}

function ScanSnapshot({ report }: { report: ResumeReport }) {
  const scan = report.scan;
  const quant = scan.bulletCount ? Math.round((scan.quantifiedBulletCount / scan.bulletCount) * 100) : 0;
  const verbs = scan.bulletCount ? Math.round((scan.actionVerbBulletCount / scan.bulletCount) * 100) : 0;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
      <h3 className="text-sm font-semibold uppercase tracking-wider">Resume scan</h3>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ScanMetric label="Words" value={scan.wordCount.toString()} detail="content depth" />
        <ScanMetric label="Bullets" value={scan.bulletCount.toString()} detail={`${quant}% quantified`} />
        <ScanMetric label="Action verbs" value={`${verbs}%`} detail={`${scan.actionVerbBulletCount} strong openers`} />
        <ScanMetric label="Contact" value={scan.contactDetected.length.toString()} detail={scan.contactDetected.join(", ") || "missing"} />
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <p className="rounded-xl border border-white/8 bg-black/10 px-4 py-3 text-xs text-foreground/60">
          <span className="block font-medium text-foreground/80">Sections detected</span>
          {scan.sectionsDetected.join(", ") || "No standard sections detected"}
        </p>
        <p className="rounded-xl border border-white/8 bg-black/10 px-4 py-3 text-xs text-foreground/60">
          <span className="block font-medium text-foreground/80">Missing or thin sections</span>
          {scan.missingSections.join(", ") || "No essential section gaps detected"}
        </p>
      </div>
    </section>
  );
}

function ScanMetric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-black/10 px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-foreground/35">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 truncate text-xs text-foreground/45">{detail}</p>
    </div>
  );
}

function ReportFilterBar({
  value,
  onChange,
}: {
  value: "all" | CheckResult["status"];
  onChange: (value: "all" | CheckResult["status"]) => void;
}) {
  const options: ["all" | CheckResult["status"], string][] = [
    ["all", "All"],
    ["fail", "Fix"],
    ["warning", "Warnings"],
    ["pass", "Passed"],
    ["info", "Info"],
  ];
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Filter className="h-4 w-4 text-brand-light" />
        Detailed checks
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`checker-filter-${id}`}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
              value === id
                ? "border-brand/45 bg-brand/15 text-brand-light"
                : "border-white/10 bg-black/10 text-foreground/55 hover:border-white/20 hover:text-foreground/80"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ status, compact = false }: { status: CheckResult["status"]; compact?: boolean }) {
  const label = status === "pass" ? "Pass" : status === "warning" ? "Warn" : status === "fail" ? "Fix" : "Info";
  const cls =
    status === "pass"
      ? "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300"
      : status === "warning"
        ? "border-amber-400/25 bg-amber-400/[0.08] text-amber-300"
        : status === "fail"
          ? "border-rose-400/25 bg-rose-400/[0.08] text-rose-300"
          : "border-white/10 bg-white/[0.04] text-foreground/50";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${cls}`}>
      {compact ? label.slice(0, 1) : label}
    </span>
  );
}

function CategorySection({
  cat,
  onApplyFix,
  onAiRewrite,
}: {
  cat: CategoryReport;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
}) {
  return (
    <section id={`cat-${cat.id}`} className="rounded-2xl border border-white/10 bg-white/[0.02]">
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider">{cat.name}</h3>
        <div className="flex items-center gap-3">
          {cat.issues > 0 && (
            <span className="text-xs text-foreground/40">
              {cat.issues} issue{cat.issues === 1 ? "" : "s"}
            </span>
          )}
          <span className={`text-sm font-semibold tabular-nums ${scoreTone(cat.score)}`}>{cat.score}%</span>
        </div>
      </div>
      <div className="divide-y divide-white/5">
        {cat.checks.map((check) => (
          <CheckCard key={check.id} check={check} onApplyFix={onApplyFix} onAiRewrite={onAiRewrite} />
        ))}
      </div>
    </section>
  );
}

function CheckCard({
  check,
  onApplyFix,
  onAiRewrite,
}: {
  check: CheckResult;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
}) {
  const [open, setOpen] = useState(check.status === "fail" || check.status === "warning");
  const icon = STATUS_ICON[check.status];

  return (
    <div className="px-5 py-4">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 text-left">
        <span className={`mt-0.5 text-base ${icon.cls}`}>{icon.glyph}</span>
        <span className="flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{check.title}</span>
            {check.engine === "llm" && (
              <span className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-brand-light">
                AI
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-sm text-foreground/55">{check.summary}</span>
        </span>
        <span className="mt-1 text-foreground/30">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="ml-8 mt-3 space-y-3">
          {check.detail && <p className="text-xs text-foreground/50">{check.detail}</p>}

          {check.evidence && check.evidence.length > 0 && (
            <div className="space-y-1.5">
              {check.evidence.map((ev, i) => (
                <EvidenceFixRow
                  key={i}
                  text={ev.text}
                  note={ev.note}
                  checkId={check.id}
                  fix={check.fix}
                  onApplyFix={onApplyFix}
                  onAiRewrite={onAiRewrite}
                />
              ))}
            </div>
          )}

          {check.items && check.items.length > 0 && (
            <div className="space-y-2.5">
              {check.items.map((item, i) => (
                <div key={i} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                  {item.title && (
                    <p className="text-sm font-medium text-rose-300/90">
                      <span className="mr-1.5">✗</span>
                      {item.title}
                    </p>
                  )}
                  {item.evidence && (
                    <div className={item.title ? "mt-2" : ""}>
                      <EvidenceFixRow
                        text={item.evidence}
                        checkId={check.id}
                        fix={item.fix ?? check.fix}
                        onApplyFix={onApplyFix}
                        onAiRewrite={onAiRewrite}
                      />
                    </div>
                  )}
                  {item.compare && (
                    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-foreground/40">Resume</p>
                        <p className="mt-1 text-xs text-foreground/75">{item.compare.resume}</p>
                      </div>
                      <span className="self-center text-foreground/30">→</span>
                      <div className="rounded-lg border border-sky-400/20 bg-sky-400/[0.05] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-sky-300/60">LinkedIn</p>
                        <p className="mt-1 text-xs text-foreground/75">{item.compare.linkedin}</p>
                      </div>
                    </div>
                  )}
                  {item.question && (
                    <p className="mt-2 text-xs text-foreground/70">
                      <span className="font-semibold text-brand-light">Q:</span> {item.question}
                    </p>
                  )}
                  {item.fix && (
                    <p className="mt-2 text-xs text-foreground/70">
                      <span className="font-semibold text-emerald-300">Fix:</span> {item.fix}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {check.fix && (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
              <p className="text-xs text-foreground/75">
                <span className="font-semibold text-emerald-300">Fix: </span>
                {check.fix}
              </p>
              <CopyButton value={check.fix} />
            </div>
          )}

          {check.faqs.length > 0 && <FaqList faqs={check.faqs} />}
        </div>
      )}
    </div>
  );
}

function EvidenceFixRow({
  text,
  note,
  checkId,
  fix,
  onApplyFix,
  onAiRewrite,
}: {
  text: string;
  note?: string;
  checkId?: string;
  fix?: string;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
}) {
  return (
    <div className="rounded-xl border border-rose-400/15 bg-rose-400/[0.06] p-3" data-testid="checker-evidence-fix-row">
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-lg border border-white/8 bg-black/10 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-rose-200/55">Evidence</p>
          <p className="mt-1 text-xs leading-relaxed text-foreground/72">
            &quot;{text}&quot;{note && <span className="ml-2 text-rose-300/80">- {note}</span>}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-emerald-200/55">Suggested fix</p>
          <p className="mt-1 text-xs leading-relaxed text-foreground/72">
            {fix || "Use AI rewrite or edit this exact line manually."}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onApplyFix(text, checkId, fix)}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/[0.08] px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-400/[0.12]"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Apply exact line
        </button>
        <button
          type="button"
          onClick={() => onAiRewrite(text)}
          className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] text-brand-light hover:bg-brand/15"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Rewrite with AI
        </button>
        {fix && <CopyButton value={fix} />}
      </div>
    </div>
  );
}

function BuilderWorkspace({
  report,
  markdown,
  visibleMarkdown,
  reportId,
  density,
  font,
  bulletStyle,
  margin,
  lineHeight,
  headingCase,
  headingStyle,
  rulePosition,
  pdfTemplate,
  selectedPreset,
  hiddenSections,
  saving,
  resumeExporting,
  historyAvailable,
  historyWarning,
  onChange,
  onSave,
  onDownloadResume,
  onDensityChange,
  onFontChange,
  onBulletStyleChange,
  onMarginChange,
  onLineHeightChange,
  onHeadingCaseChange,
  onHeadingStyleChange,
  onRulePositionChange,
  onPdfTemplateChange,
  onApplyPreset,
  onHiddenSectionsChange,
  onRevisionNeeded,
  editorRevision,
  onError,
}: {
  report: ResumeReport;
  markdown: string;
  visibleMarkdown: string;
  reportId: string | null;
  density: EditorDensity;
  font: EditorFont;
  bulletStyle: EditorBulletStyle;
  margin: EditorMargin;
  lineHeight: EditorLineHeight;
  headingCase: EditorHeadingCase;
  headingStyle: EditorHeadingStyle;
  rulePosition: EditorRulePosition;
  pdfTemplate: ResumePdfTemplate;
  selectedPreset: ResumeBuilderSettings["templateId"];
  hiddenSections: string[];
  saving: boolean;
  resumeExporting: boolean;
  historyAvailable: boolean;
  historyWarning: string;
  onChange: (markdown: string) => void;
  onSave: () => void;
  onDownloadResume: () => void;
  onDensityChange: (density: EditorDensity) => void;
  onFontChange: (font: EditorFont) => void;
  onBulletStyleChange: (style: EditorBulletStyle) => void;
  onMarginChange: (margin: EditorMargin) => void;
  onLineHeightChange: (lineHeight: EditorLineHeight) => void;
  onHeadingCaseChange: (headingCase: EditorHeadingCase) => void;
  onHeadingStyleChange: (headingStyle: EditorHeadingStyle) => void;
  onRulePositionChange: (rulePosition: EditorRulePosition) => void;
  onPdfTemplateChange: (template: ResumePdfTemplate) => void;
  onApplyPreset: (preset: ResumeTemplateConfig) => void;
  onHiddenSectionsChange: (sections: string[]) => void;
  onRevisionNeeded: () => void;
  editorRevision: number;
  onError: (message: string) => void;
}) {
  const sections = getMarkdownSections(markdown);
  const fixes = report.summary.editorHints.filter((hint) => hint.fix);
  const fixText = fixes.map((hint, index) => `${index + 1}. ${hint.title}: ${hint.fix}`).join("\n");
  const visibleWords = visibleMarkdown.split(/\s+/).filter(Boolean).length;
  const hidden = new Set(hiddenSections);

  function toggleSection(section: string) {
    const next = hidden.has(section)
      ? hiddenSections.filter((item) => item !== section)
      : [...hiddenSections, section];
    onHiddenSectionsChange(next);
  }

  function addSection() {
    const next = `${markdown.trim()}\n\n## New Section\n- New bullet\n`;
    onChange(next);
    onRevisionNeeded();
  }

  function resetTemplateControls() {
    onApplyPreset(RESUME_TEMPLATES[0]);
  }

  return (
    <section
      className="rounded-[22px] border border-white/10 bg-white/[0.035] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.24)]"
      data-testid="resume-builder-workspace"
    >
      <div className="flex flex-col gap-3 border-b border-white/8 pb-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <LayoutTemplate className="h-4 w-4 text-brand-light" />
            <h3 className="text-sm font-semibold uppercase tracking-wider">Resume canvas</h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-foreground/45">
            Edit the resume directly, apply fixes to exact bullets, then save the draft or export the polished version.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Segmented
            label="Export"
            value={pdfTemplate}
            options={[
              ["classic", "Classic"],
              ["modern", "Modern"],
            ]}
            onChange={(value) => onPdfTemplateChange(value as ResumePdfTemplate)}
          />
          <Segmented
            label="Density"
            value={density}
            options={[
              ["comfortable", "Comfort"],
              ["compact", "Compact"],
              ["spacious", "Spacious"],
            ]}
            onChange={(value) => onDensityChange(value as EditorDensity)}
          />
          <Segmented
            label="Font"
            value={font}
            options={[
              ["verdanaSans", "V-Sans"],
              ["verdanaSerif", "V-Serif"],
              ["roboto", "Roboto"],
              ["droid", "Serif"],
            ]}
            onChange={(value) => onFontChange(value as EditorFont)}
          />
          <Segmented
            label="Margin"
            value={margin}
            options={[
              ["narrow", "Narrow"],
              ["normal", "Normal"],
              ["wide", "Wide"],
            ]}
            onChange={(value) => onMarginChange(value as EditorMargin)}
          />
          <Segmented
            label="Line"
            value={lineHeight}
            options={[
              ["tight", "Tight"],
              ["normal", "Normal"],
              ["relaxed", "Relaxed"],
            ]}
            onChange={(value) => onLineHeightChange(value as EditorLineHeight)}
          />
          <Segmented
            label="Title"
            value={headingStyle}
            options={[
              ["ruled", "Ruled"],
              ["shaded", "Shaded"],
            ]}
            onChange={(value) => onHeadingStyleChange(value as EditorHeadingStyle)}
          />
          <Segmented
            label="Case"
            value={headingCase}
            options={[
              ["uppercase", "Upper"],
              ["normal", "Normal"],
            ]}
            onChange={(value) => onHeadingCaseChange(value as EditorHeadingCase)}
          />
          <Segmented
            label="Rule"
            value={rulePosition}
            options={[
              ["below", "Below"],
              ["above", "Above"],
            ]}
            onChange={(value) => onRulePositionChange(value as EditorRulePosition)}
          />
          <Segmented
            label="Bullets"
            value={bulletStyle}
            options={[
              ["dot", "Dot"],
              ["dash", "Dash"],
              ["square", "Square"],
              ["circle", "Circle"],
              ["decimal", "1. 2."],
            ]}
            onChange={(value) => onBulletStyleChange(value as EditorBulletStyle)}
          />
        </div>
      </div>

      <div className="mt-4 grid gap-2 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {RESUME_TEMPLATES.map((preset) => (
          <button
            key={preset.templateId}
            type="button"
            data-testid={`resume-template-${preset.templateId}`}
            aria-pressed={selectedPreset === preset.templateId}
            onClick={() => onApplyPreset(preset)}
            className={`group rounded-xl border p-3 text-left transition-colors ${
              selectedPreset === preset.templateId
                ? "border-brand/45 bg-brand/10 shadow-[0_0_0_1px_rgba(61,129,227,0.18)]"
                : "border-white/10 bg-black/10 hover:border-white/20 hover:bg-white/[0.04]"
            }`}
          >
            <span className="mb-3 block h-16 rounded-lg border border-white/10 bg-white/[0.04] p-2">
              <span className="block h-2 w-16 rounded-full" style={{ backgroundColor: preset.accent }} />
              <span className="mt-3 block h-1.5 w-full rounded-full bg-white/45" />
              <span className="mt-1.5 block h-1.5 w-3/4 rounded-full bg-white/25" />
              <span className="mt-2 block h-px w-full" style={{ backgroundColor: preset.accent }} />
            </span>
            <span className="text-[10px] uppercase tracking-wider text-foreground/35">{preset.group}</span>
            <span className="mt-1 block text-sm font-semibold text-foreground/85">{preset.label}</span>
            <span className="mt-1.5 block text-xs leading-relaxed text-foreground/50">{preset.description}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 2xl:grid-cols-[minmax(560px,1fr)_320px]">
        <DocumentEditor
          markdown={markdown}
          onChange={onChange}
          jdText=""
          canAi
          onError={onError}
          revision={editorRevision}
          density={density}
          font={font}
          bulletStyle={bulletStyle}
          margin={margin}
          lineHeight={lineHeight}
          headingCase={headingCase}
          headingStyle={headingStyle}
          rulePosition={rulePosition}
        />

        <aside className="space-y-3">
          <div className="rounded-xl border border-white/8 bg-black/10 p-4">
            <p className="text-xs uppercase tracking-wider text-foreground/35">Builder stats</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <StatTile label="Words" value={visibleWords.toString()} detail="visible export" tone="text-foreground" />
              <StatTile label="Sections" value={sections.length.toString()} detail="detected" tone="text-foreground" />
            </div>
          </div>

          {sections.length > 0 && (
            <div className="rounded-xl border border-white/8 bg-black/10 p-4">
              <p className="text-xs uppercase tracking-wider text-foreground/35">Export sections</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {sections.map((section) => (
                  <label
                    key={section}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-foreground/65"
                  >
                    <input
                      type="checkbox"
                      checked={!hidden.has(section)}
                      onChange={() => toggleSection(section)}
                      className="h-3 w-3 accent-brand"
                    />
                    {section}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/8 bg-black/10 p-4">
            <p className="text-xs uppercase tracking-wider text-foreground/35">Editor hints</p>
            <div className="mt-3 space-y-2">
              {report.summary.editorHints.slice(0, 5).map((hint) => (
                <ActionRow key={hint.id} action={hint} />
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            {!historyAvailable && historyWarning && (
              <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-100/75">
                {historyWarning}
              </p>
            )}
            <button
              type="button"
              data-testid="checker-save-draft"
              onClick={onSave}
              disabled={saving || !reportId || !historyAvailable}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save draft"}
            </button>
            <button
              type="button"
              data-testid="checker-download-resume"
              onClick={onDownloadResume}
              disabled={resumeExporting}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/75 hover:bg-white/5 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {resumeExporting ? "Preparing..." : "Download resume PDF"}
            </button>
            <CopyButton value={fixText || "No editor fixes found."} />
            <button
              type="button"
              onClick={addSection}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/60 hover:bg-white/5"
            >
              <PencilLine className="h-4 w-4" />
              Add section
            </button>
            <button
              type="button"
              onClick={onRevisionNeeded}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/60 hover:bg-white/5"
            >
              <RotateCcw className="h-4 w-4" />
              Refresh editor
            </button>
            <button
              type="button"
              onClick={resetTemplateControls}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/60 hover:bg-white/5"
            >
              <RotateCcw className="h-4 w-4" />
              Reset look
            </button>
          </div>
        </aside>
      </div>
    </section>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
      <span className="pl-2 text-[10px] uppercase tracking-wider text-foreground/35">{label}</span>
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
            value === id ? "bg-brand/20 text-brand-light" : "text-foreground/50 hover:text-foreground/80"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.015] p-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-foreground/35">FAQs</p>
      <div className="mt-1.5 space-y-1">
        {faqs.map((f, i) => (
          <div key={i}>
            <button
              onClick={() => setOpenIdx(openIdx === i ? null : i)}
              className="flex w-full items-center gap-2 py-1 text-left text-xs text-brand-light/90 hover:text-brand-light"
            >
              <span>{openIdx === i ? "−" : "+"}</span>
              {f.q}
            </button>
            {openIdx === i && <p className="pb-1.5 pl-5 text-xs leading-relaxed text-foreground/55">{f.a}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="flex-shrink-0 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-foreground/60 hover:bg-white/5"
    >
      <span className="inline-flex items-center gap-1">
        <Copy className="h-3 w-3" />
        {copied ? "Copied!" : "Copy"}
      </span>
    </button>
  );
}
