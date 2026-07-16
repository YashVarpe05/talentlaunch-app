import type { ResumeBuilderSettings } from "./resume-templates";
import type { ResumeExportVerificationBundle } from "./resume-export-verification";
import type { JobMatchIntelligence } from "./resume-job-intelligence";

export type ResumeMarkdownSection = { key: string; heading: string; markdown: string };
export type ResumeMarkdownParts = { header: string; sections: ResumeMarkdownSection[] };
export type ResumeVariantPatch = {
  version: "1.0";
  header?: string;
  sectionOrder?: string[];
  sections?: Record<string, { heading: string; markdown: string }>;
  removedSections?: string[];
  draftContext?: { hiddenSections: Record<string, string> };
};

export type ResumeVariantComparison = {
  changedHeader: boolean;
  addedSections: string[];
  changedSections: string[];
  removedSections: string[];
  reordered: boolean;
};

export type ResumeVariantRebaseChoice = "current" | "variant";
export type ResumeVariantRebaseConflict = {
  key: string;
  kind: "header" | "section" | "order";
  label: string;
  oldBase: string | null;
  currentBase: string | null;
  variant: string | null;
};
export type ResumeVariantRebasePreview = {
  baseChanges: ResumeVariantComparison;
  conflicts: ResumeVariantRebaseConflict[];
};

export type ResumeVariantReadinessReport = {
  schemaVersion: "1.0";
  generatedAt: string;
  source: "application" | "practice" | "manual";
  targetRole: string | null;
  company: string | null;
  applicationId: string | null;
  sourceContext?: {
    baseVersionId: string;
    jobFingerprint: string | null;
  };
  resumeQuality: {
    score: number | null;
    status: "final" | "provisional" | "withheld";
    confidence: number;
  };
  jobMatch: JobMatchIntelligence | null;
  exportVerification: ResumeExportVerificationBundle;
  readiness: {
    status: "ready" | "needs_review";
    blockers: string[];
    warnings: string[];
  };
};

export type ResumeVariantMetrics = {
  resumeQualityScore: number | null;
  jobFitScore: number | null;
  exportCertified: boolean;
  verified90Plus: boolean;
};

export type ResumeVariantFreshnessReason = "base_resume_changed" | "job_description_changed" | "application_missing" | "verification_context_missing";
export type ResumeVariantFreshness = {
  status: "current" | "stale" | "unknown";
  reasons: ResumeVariantFreshnessReason[];
};

export type ResumeVariantExportFormat = "pdf" | "docx";

function normalize(markdown: string): string { return `${markdown.replace(/\r\n/g, "\n").trim()}\n`; }
function slug(value: string): string { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section"; }

export function buildResumeVariantReadinessReport(input: {
  source: ResumeVariantReadinessReport["source"];
  targetRole: string | null;
  company: string | null;
  applicationId: string | null;
  sourceContext?: ResumeVariantReadinessReport["sourceContext"];
  resumeQuality: ResumeVariantReadinessReport["resumeQuality"];
  jobMatch: JobMatchIntelligence | null;
  exportVerification: ResumeExportVerificationBundle;
  generatedAt?: string;
}): ResumeVariantReadinessReport {
  const blockers = [
    !input.exportVerification.pdf.certified ? "PDF export did not pass parser and layout certification." : null,
    !input.exportVerification.docx.certified ? "DOCX export did not pass parser and layout certification." : null,
  ].filter((value): value is string => Boolean(value));
  const warnings = [
    input.resumeQuality.score != null && input.resumeQuality.score < 90
      ? `Resume Quality is ${Math.round(input.resumeQuality.score)}/100; the 90+ quality target is not yet verified.`
      : null,
    input.jobMatch?.missingRequiredSkills.length
      ? `${input.jobMatch.missingRequiredSkills.length} required role ${input.jobMatch.missingRequiredSkills.length === 1 ? "skill needs" : "skills need"} truthful evidence.`
      : null,
    input.jobMatch && input.jobMatch.score < 55
      ? "Role fit is currently a stretch based on evidence visible in this Resume."
      : null,
  ].filter((value): value is string => Boolean(value));

  return {
    schemaVersion: "1.0",
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    source: input.source,
    targetRole: input.targetRole,
    company: input.company,
    applicationId: input.applicationId,
    ...(input.sourceContext ? { sourceContext: input.sourceContext } : {}),
    resumeQuality: input.resumeQuality,
    jobMatch: input.jobMatch,
    exportVerification: input.exportVerification,
    readiness: { status: blockers.length ? "needs_review" : "ready", blockers, warnings },
  };
}

function storedJobFingerprint(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const context = (value as Record<string, unknown>).sourceContext;
  if (!context || typeof context !== "object" || Array.isArray(context)) return null;
  const fingerprint = (context as Record<string, unknown>).jobFingerprint;
  return typeof fingerprint === "string" && /^[0-9a-f]{64}$/.test(fingerprint) ? fingerprint : null;
}

export function readResumeVariantFreshness(input: {
  report: unknown;
  baseVersionId: string;
  currentBaseVersionId: string;
  applicationId: string | null;
  currentJobFingerprint: string | null;
}): ResumeVariantFreshness {
  const reasons: ResumeVariantFreshnessReason[] = [];
  if (input.baseVersionId !== input.currentBaseVersionId) reasons.push("base_resume_changed");
  if (input.applicationId) {
    const storedFingerprint = storedJobFingerprint(input.report);
    if (!input.currentJobFingerprint) reasons.push("application_missing");
    else if (!storedFingerprint) reasons.push("verification_context_missing");
    else if (storedFingerprint !== input.currentJobFingerprint) reasons.push("job_description_changed");
  }
  const definitelyStale = reasons.some((reason) => reason !== "verification_context_missing");
  return { status: definitelyStale ? "stale" : reasons.length ? "unknown" : "current", reasons };
}

export function resumeVariantFreshnessMessages(freshness: ResumeVariantFreshness): string[] {
  return freshness.reasons.map((reason) => ({
    base_resume_changed: "The Base Resume has a newer version.",
    job_description_changed: "The linked role, company, or job description changed.",
    application_missing: "The linked application is no longer available.",
    verification_context_missing: "This older variant needs one fresh verification before export.",
  })[reason]);
}

export function readResumeVariantMetrics(value: unknown): ResumeVariantMetrics {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { resumeQualityScore: null, jobFitScore: null, exportCertified: false, verified90Plus: false };
  }
  const report = value as Record<string, unknown>;
  const quality = report.resumeQuality && typeof report.resumeQuality === "object"
    ? report.resumeQuality as Record<string, unknown>
    : null;
  const jobMatch = report.jobMatch && typeof report.jobMatch === "object"
    ? report.jobMatch as Record<string, unknown>
    : null;
  const verification = report.exportVerification && typeof report.exportVerification === "object"
    ? report.exportVerification as Record<string, unknown>
    : null;
  const pdf = verification?.pdf && typeof verification.pdf === "object" ? verification.pdf as Record<string, unknown> : null;
  const docx = verification?.docx && typeof verification.docx === "object" ? verification.docx as Record<string, unknown> : null;
  const number = (candidate: unknown) => typeof candidate === "number" && Number.isFinite(candidate) ? candidate : null;

  return {
    resumeQualityScore: number(quality?.score),
    jobFitScore: number(jobMatch?.score) ?? number(report.score),
    exportCertified: pdf?.certified === true && docx?.certified === true,
    verified90Plus: verification?.verified90Plus === true,
  };
}

export function isResumeVariantExportCertified(value: unknown): boolean {
  return readResumeVariantMetrics(value).exportCertified;
}

export function resumeVariantExportFilename(name: string, format: ResumeVariantExportFormat): string {
  const base = name.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "resume";
  return `${base}.${format}`;
}

export function splitResumeMarkdown(markdown: string): ResumeMarkdownParts {
  const normalized = normalize(markdown);
  const matches = [...normalized.matchAll(/^##\s+(.+)$/gm)];
  const header = normalize(normalized.slice(0, matches[0]?.index ?? normalized.length));
  const counts = new Map<string, number>();
  const sections = matches.map((match, index) => {
    const heading = match[1].trim();
    const base = slug(heading);
    const occurrence = (counts.get(base) ?? 0) + 1;
    counts.set(base, occurrence);
    const start = match.index ?? 0;
    const end = matches[index + 1]?.index ?? normalized.length;
    return { key: `${base}:${occurrence}`, heading, markdown: normalize(normalized.slice(start, end)) };
  });
  return { header, sections };
}

export function joinResumeMarkdown(parts: ResumeMarkdownParts): string {
  return normalize([parts.header.trim(), ...parts.sections.map((section) => section.markdown.trim())].filter(Boolean).join("\n\n"));
}

export function buildResumeVariantPatch(
  baseMarkdown: string,
  variantMarkdown: string,
  draftContext?: ResumeVariantPatch["draftContext"],
): ResumeVariantPatch {
  const base = splitResumeMarkdown(baseMarkdown);
  const variant = splitResumeMarkdown(variantMarkdown);
  const baseByKey = new Map(base.sections.map((section) => [section.key, section]));
  const variantByKey = new Map(variant.sections.map((section) => [section.key, section]));
  const sections = Object.fromEntries(variant.sections.filter((section) => baseByKey.get(section.key)?.markdown !== section.markdown).map((section) => [section.key, { heading: section.heading, markdown: section.markdown }]));
  const removedSections = base.sections.filter((section) => !variantByKey.has(section.key)).map((section) => section.key);
  const baseOrder = base.sections.map((section) => section.key);
  const sectionOrder = variant.sections.map((section) => section.key);
  return {
    version: "1.0",
    ...(base.header !== variant.header ? { header: variant.header } : {}),
    ...(baseOrder.join("|") !== sectionOrder.join("|") ? { sectionOrder } : {}),
    ...(Object.keys(sections).length ? { sections } : {}),
    ...(removedSections.length ? { removedSections } : {}),
    ...(draftContext && Object.keys(draftContext.hiddenSections).length ? { draftContext } : {}),
  };
}

export function applyResumeVariantPatch(baseMarkdown: string, patch: ResumeVariantPatch): string {
  const base = splitResumeMarkdown(baseMarkdown);
  const removed = new Set(patch.removedSections ?? []);
  const sections = new Map(base.sections.filter((section) => !removed.has(section.key)).map((section) => [section.key, section]));
  for (const [key, value] of Object.entries(patch.sections ?? {})) sections.set(key, { key, heading: value.heading, markdown: normalize(value.markdown) });
  const order = patch.sectionOrder ?? base.sections.map((section) => section.key);
  const ordered = order.map((key) => sections.get(key)).filter((section): section is ResumeMarkdownSection => Boolean(section));
  for (const section of sections.values()) if (!order.includes(section.key)) ordered.push(section);
  return joinResumeMarkdown({ header: patch.header ?? base.header, sections: ordered });
}

export function compareResumeVariant(baseMarkdown: string, patch: ResumeVariantPatch): ResumeVariantComparison {
  const base = splitResumeMarkdown(baseMarkdown);
  const resolved = splitResumeMarkdown(applyResumeVariantPatch(baseMarkdown, patch));
  const baseKeys = new Set(base.sections.map((section) => section.key));
  const resolvedKeys = new Set(resolved.sections.map((section) => section.key));
  return {
    changedHeader: base.header !== resolved.header,
    addedSections: resolved.sections.filter((section) => !baseKeys.has(section.key)).map((section) => section.heading),
    changedSections: resolved.sections.filter((section) => baseKeys.has(section.key) && base.sections.find((item) => item.key === section.key)?.markdown !== section.markdown).map((section) => section.heading),
    removedSections: base.sections.filter((section) => !resolvedKeys.has(section.key)).map((section) => section.heading),
    reordered: base.sections.map((section) => section.key).filter((key) => resolvedKeys.has(key)).join("|") !== resolved.sections.map((section) => section.key).filter((key) => baseKeys.has(key)).join("|"),
  };
}

function sectionMap(parts: ResumeMarkdownParts): Map<string, ResumeMarkdownSection> {
  return new Map(parts.sections.map((section) => [section.key, section]));
}

function changed(value: string | undefined, base: string | undefined): boolean {
  return value !== base;
}

export function previewResumeVariantRebase(oldBaseMarkdown: string, currentBaseMarkdown: string, patch: ResumeVariantPatch): ResumeVariantRebasePreview {
  const oldBase = splitResumeMarkdown(oldBaseMarkdown);
  const currentBase = splitResumeMarkdown(currentBaseMarkdown);
  const variant = splitResumeMarkdown(applyResumeVariantPatch(oldBaseMarkdown, patch));
  const oldSections = sectionMap(oldBase);
  const currentSections = sectionMap(currentBase);
  const variantSections = sectionMap(variant);
  const conflicts: ResumeVariantRebaseConflict[] = [];

  if (changed(currentBase.header, oldBase.header) && changed(variant.header, oldBase.header) && currentBase.header !== variant.header) {
    conflicts.push({ key: "$header", kind: "header", label: "Contact header", oldBase: oldBase.header, currentBase: currentBase.header, variant: variant.header });
  }

  const keys = new Set([...oldSections.keys(), ...currentSections.keys(), ...variantSections.keys()]);
  for (const key of keys) {
    const oldSection = oldSections.get(key);
    const currentSection = currentSections.get(key);
    const variantSection = variantSections.get(key);
    if (changed(currentSection?.markdown, oldSection?.markdown) && changed(variantSection?.markdown, oldSection?.markdown) && currentSection?.markdown !== variantSection?.markdown) {
      conflicts.push({
        key,
        kind: "section",
        label: variantSection?.heading ?? currentSection?.heading ?? oldSection?.heading ?? key,
        oldBase: oldSection?.markdown ?? null,
        currentBase: currentSection?.markdown ?? null,
        variant: variantSection?.markdown ?? null,
      });
    }
  }

  const oldOrder = oldBase.sections.map((section) => section.key);
  const currentOrder = currentBase.sections.map((section) => section.key);
  const variantOrder = variant.sections.map((section) => section.key);
  if (currentOrder.join("|") !== oldOrder.join("|") && variantOrder.join("|") !== oldOrder.join("|") && currentOrder.join("|") !== variantOrder.join("|")) {
    const labels = (parts: ResumeMarkdownParts) => parts.sections.map((section) => section.heading).join(" -> ");
    conflicts.push({ key: "$order", kind: "order", label: "Section order", oldBase: labels(oldBase), currentBase: labels(currentBase), variant: labels(variant) });
  }

  return { baseChanges: compareResumeVariant(oldBaseMarkdown, buildResumeVariantPatch(oldBaseMarkdown, currentBaseMarkdown)), conflicts };
}

export function rebaseResumeVariant(input: {
  oldBaseMarkdown: string;
  currentBaseMarkdown: string;
  patch: ResumeVariantPatch;
  resolutions?: Record<string, ResumeVariantRebaseChoice>;
}): { markdown: string | null; preview: ResumeVariantRebasePreview; unresolved: string[] } {
  const preview = previewResumeVariantRebase(input.oldBaseMarkdown, input.currentBaseMarkdown, input.patch);
  const resolutions = input.resolutions ?? {};
  const unresolved = preview.conflicts.filter((conflict) => resolutions[conflict.key] !== "current" && resolutions[conflict.key] !== "variant").map((conflict) => conflict.key);
  if (unresolved.length) return { markdown: null, preview, unresolved };

  const oldBase = splitResumeMarkdown(input.oldBaseMarkdown);
  const currentBase = splitResumeMarkdown(input.currentBaseMarkdown);
  const variant = splitResumeMarkdown(applyResumeVariantPatch(input.oldBaseMarkdown, input.patch));
  const oldSections = sectionMap(oldBase);
  const currentSections = sectionMap(currentBase);
  const variantSections = sectionMap(variant);
  const conflictKeys = new Set(preview.conflicts.map((conflict) => conflict.key));
  const chooseVariant = (key: string) => conflictKeys.has(key) ? resolutions[key] === "variant" : true;

  const header = conflictKeys.has("$header")
    ? resolutions.$header === "variant" ? variant.header : currentBase.header
    : changed(variant.header, oldBase.header) ? variant.header : currentBase.header;

  const mergedSections = new Map<string, ResumeMarkdownSection>();
  const keys = new Set([...oldSections.keys(), ...currentSections.keys(), ...variantSections.keys()]);
  for (const key of keys) {
    const oldSection = oldSections.get(key);
    const currentSection = currentSections.get(key);
    const variantSection = variantSections.get(key);
    const selected = conflictKeys.has(key)
      ? chooseVariant(key) ? variantSection : currentSection
      : changed(variantSection?.markdown, oldSection?.markdown) ? variantSection : currentSection;
    if (selected) mergedSections.set(key, selected);
  }

  const oldOrder = oldBase.sections.map((section) => section.key);
  const currentOrder = currentBase.sections.map((section) => section.key);
  const variantOrder = variant.sections.map((section) => section.key);
  const preferredOrder = conflictKeys.has("$order")
    ? resolutions.$order === "variant" ? variantOrder : currentOrder
    : variantOrder.join("|") !== oldOrder.join("|") ? variantOrder : currentOrder;
  const order = [...new Set([...preferredOrder, ...currentOrder, ...variantOrder])].filter((key) => mergedSections.has(key));
  return { markdown: joinResumeMarkdown({ header, sections: order.map((key) => mergedSections.get(key)!) }), preview, unresolved: [] };
}

export function buildPresentationPatch(settings: ResumeBuilderSettings, base: ResumeBuilderSettings): Partial<ResumeBuilderSettings> {
  return Object.fromEntries(Object.entries(settings).filter(([key, value]) => value !== base[key as keyof ResumeBuilderSettings])) as Partial<ResumeBuilderSettings>;
}
