import "server-only";

import { isDeepStrictEqual } from "node:util";
import { DEFAULT_BUILDER_SETTINGS, normalizeBuilderSettings, type ResumeBuilderSettings } from "./resume-templates";
import { applyBuilderIdentitySnapshot, builderDocumentToMarkdown, reconcileBuilderDocument, synchronizeBuilderSections, validateBuilderDocument } from "./resume-builder-document";
import { analyzeResumeBuilderDocument } from "./resume-builder-analysis";
import { verifyResumeExports } from "./resume-export-verification";
import { parseResumeTextDocument } from "./resume-parser";
import { applyResumeVariantPatch, buildPresentationPatch, buildResumeVariantPatch, buildResumeVariantReadinessReport, compareResumeVariant, previewResumeVariantRebase, readResumeVariantFreshness, readResumeVariantMetrics, rebaseResumeVariant, type ResumeVariantPatch, type ResumeVariantReadinessReport, type ResumeVariantRebaseChoice } from "./resume-variants";
import { getBaseResumeResource, getResumeVersion, listResumeVersions } from "./resume-repository";
import { buildCanonicalResumeDocument, resumeDocumentToMarkdown, validateCanonicalResumeDocument, type CanonicalResumeDocument } from "./resume-foundation";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import { getResumeBuilderEvidenceContext, listResumeProfileSuggestions } from "./profile-sync-repository";
import { getApplication, listApplicationJobDescriptions, type ApplicationJobDescription } from "./applications";
import { buildApplicationJobTargets, buildPracticeJobTargets } from "./role-discovery";
import { MAX_RESUME_BUILDER_HIDDEN_SECTIONS, type ResumeBuilderDraft, type ResumeBuilderState, type ResumeVariantSummary, type ResumeVariantType } from "./resume-builder-contract";

export type { ResumeBuilderDraft, ResumeBuilderState, ResumeVariantSummary, ResumeVariantType } from "./resume-builder-contract";

export class ResumeBuilderError extends Error {
  constructor(public readonly code: "BASE_RESUME_REQUIRED" | "STALE_BASE_VERSION" | "DRAFT_INVALID" | "DRAFT_CONFLICT" | "VARIANT_NOT_FOUND" | "VARIANT_CONFLICT" | "VARIANT_STALE" | "VARIANT_REBASE_CONFLICT" | "APPLICATION_NOT_FOUND" | "DEPENDENCY_UNAVAILABLE", message: string, public readonly status: number) {
    super(message);
    this.name = "ResumeBuilderError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Resume Builder storage is unavailable.", 503);
  return supabase;
}

const MAX_HIDDEN_SECTION_KEY_CHARS = 180;
const MAX_HIDDEN_SECTION_BYTES = 120_000;

export function normalizeResumeBuilderHiddenSections(value: unknown): Record<string, string> {
  if (value == null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ResumeBuilderError("DRAFT_INVALID", "Hidden Resume sections must be an object.", 400);
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_RESUME_BUILDER_HIDDEN_SECTIONS) {
    throw new ResumeBuilderError("DRAFT_INVALID", `A Resume Draft can hide at most ${MAX_RESUME_BUILDER_HIDDEN_SECTIONS} sections.`, 400);
  }
  let totalBytes = 0;
  for (const [key, section] of entries) {
    if (!key || key.length > MAX_HIDDEN_SECTION_KEY_CHARS || key.includes("\0") || typeof section !== "string" || !section.trim()) {
      throw new ResumeBuilderError("DRAFT_INVALID", "Hidden Resume section data is invalid.", 400);
    }
    totalBytes += Buffer.byteLength(key) + Buffer.byteLength(section);
  }
  if (totalBytes > MAX_HIDDEN_SECTION_BYTES) {
    throw new ResumeBuilderError("DRAFT_INVALID", "Hidden Resume section data is too large.", 413);
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

function variantType(value: unknown): ResumeVariantType {
  const allowed: ResumeVariantType[] = ["master", "frontend", "backend", "ai", "internship", "research", "company", "role", "custom"];
  return typeof value === "string" && allowed.includes(value as ResumeVariantType) ? value as ResumeVariantType : "custom";
}

async function currentBase(userId: string) {
  const lineage = await getBaseResumeResource(userId);
  if (!lineage?.currentVersionId) throw new ResumeBuilderError("BASE_RESUME_REQUIRED", "Upload a Base Resume before opening the Builder.", 404);
  const version = await getResumeVersion(userId, lineage.currentVersionId);
  if (!version) throw new ResumeBuilderError("BASE_RESUME_REQUIRED", "The current Base Resume version is unavailable.", 404);
  return { lineage, version, markdown: resumeDocumentToMarkdown(version.document) };
}

function builderDocument(markdown: string, base: CanonicalResumeDocument, settings: ResumeBuilderSettings): CanonicalResumeDocument {
  const document = buildCanonicalResumeDocument(markdown, {
    documentId: base.documentId,
    originalName: base.metadata.originalName,
    source: "builder",
  }).document;
  return { ...document, presentation: settings };
}

function draftDocument(value: unknown, markdown: string, base: CanonicalResumeDocument, settings: ResumeBuilderSettings): CanonicalResumeDocument {
  const document = validateCanonicalResumeDocument(value) ? value : builderDocument(markdown, base, settings);
  return { ...synchronizeBuilderSections(document), presentation: settings };
}

function targetRole(value: unknown): string | null {
  const role = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 160) : "";
  return role.length >= 2 ? role : null;
}

const BUILDER_DRAFT_COLUMNS = "id, base_resume_id, base_version_id, title, builder_markdown, document_json, builder_settings, hidden_sections, target_role, revision, active_variant_id, updated_at";

function storedBuilderDraft(row: Record<string, unknown>, baseDocument: CanonicalResumeDocument): ResumeBuilderDraft {
  const markdown = String(row.builder_markdown);
  const settings = normalizeBuilderSettings(row.builder_settings);
  return {
    id: String(row.id),
    baseResumeId: String(row.base_resume_id),
    baseVersionId: String(row.base_version_id),
    title: String(row.title),
    markdown,
    document: draftDocument(row.document_json, markdown, baseDocument, settings),
    settings,
    hiddenSections: normalizeResumeBuilderHiddenSections(row.hidden_sections),
    revision: Number(row.revision),
    activeVariantId: row.active_variant_id ? String(row.active_variant_id) : null,
    targetRole: targetRole(row.target_role),
    updatedAt: String(row.updated_at),
  };
}

function companyName(value: unknown): string | null {
  const company = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  return company || null;
}

function variantReportSource(value: unknown): ResumeVariantReadinessReport["source"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "manual";
  const source = (value as Record<string, unknown>).source;
  return source === "application" || source === "practice" ? source : "manual";
}

function applicationJobFingerprint(application: Pick<ApplicationJobDescription, "company" | "role_title" | "jd_text">): string {
  return sha256Hex(stableResumeJson({
    company: application.company.replace(/\s+/g, " ").trim(),
    role: application.role_title.replace(/\s+/g, " ").trim(),
    jobDescription: application.jd_text.replace(/\s+/g, " ").trim(),
  }));
}

type VariantFreshnessContext = { currentBaseVersionId: string; applicationFingerprints: Map<string, string> };

function variantSummary(row: Record<string, unknown>, context: VariantFreshnessContext): ResumeVariantSummary {
  const metrics = readResumeVariantMetrics(row.tailoring_report);
  const applicationId = row.application_id ? String(row.application_id) : null;
  return {
    id: String(row.id), name: String(row.name), type: variantType(row.variant_type),
    targetRole: row.target_role ? String(row.target_role) : null,
    company: row.company ? String(row.company) : null,
    baseVersionId: String(row.base_version_id), applicationId,
    status: row.status as ResumeVariantSummary["status"],
    ...metrics,
    freshness: readResumeVariantFreshness({
      report: row.tailoring_report,
      baseVersionId: String(row.base_version_id),
      currentBaseVersionId: context.currentBaseVersionId,
      applicationId,
      currentJobFingerprint: applicationId ? context.applicationFingerprints.get(applicationId) ?? null : null,
    }),
    updatedAt: String(row.updated_at),
  };
}

async function freshnessContextForRows(userId: string, baseVersionId: string, rows: Record<string, unknown>[]): Promise<VariantFreshnessContext> {
  const applicationIds = [...new Set(rows.map((row) => row.application_id ? String(row.application_id) : null).filter((id): id is string => Boolean(id)))];
  if (!applicationIds.length) return { currentBaseVersionId: baseVersionId, applicationFingerprints: new Map() };
  const supabase = client();
  let { data, error } = await supabase.from("applications").select("id, company, role_title, jd_text").eq("user_id", userId).in("id", applicationIds).is("deleted_at", null);
  if (error && isMissingSchemaError(error)) ({ data, error } = await supabase.from("applications").select("id, company, role_title, jd_text").eq("user_id", userId).in("id", applicationIds));
  if (error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Linked applications could not be checked for Resume Variant updates.", 503);
  return {
    currentBaseVersionId: baseVersionId,
    applicationFingerprints: new Map((data ?? []).map((application) => [String(application.id), applicationJobFingerprint({
      company: String(application.company),
      role_title: String(application.role_title),
      jd_text: String(application.jd_text),
    })])),
  };
}

async function listResumeVariantRows(userId: string, includeArchived = false): Promise<Record<string, unknown>[]> {
  let query = client().from("resume_variants").select("id, name, variant_type, target_role, company, base_version_id, application_id, tailoring_report, status, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(100);
  if (!includeArchived) query = query.neq("status", "archived");
  const { data, error } = await query;
  if (error) {
    if (isMissingSchemaError(error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Apply the Resume Builder migration.", 503);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Resume variants could not be loaded.", 503);
  }
  return (data ?? []) as Record<string, unknown>[];
}

export async function listResumeVariants(userId: string, includeArchived = false): Promise<ResumeVariantSummary[]> {
  const [base, rows] = await Promise.all([currentBase(userId), listResumeVariantRows(userId, includeArchived)]);
  const context = await freshnessContextForRows(userId, base.version.id, rows);
  return rows.map((row) => variantSummary(row, context));
}

export async function getResumeBuilderState(userId: string): Promise<ResumeBuilderState> {
  const base = await currentBase(userId);
  const supabase = client();
  const [draftResult, variantRows, versions, profileSuggestions, evidenceContext, applications] = await Promise.all([
    supabase.from("resume_builder_drafts").select("id, base_resume_id, base_version_id, title, builder_markdown, document_json, builder_settings, hidden_sections, target_role, revision, active_variant_id, status, updated_at").eq("user_id", userId).eq("base_resume_id", base.lineage.id).maybeSingle(),
    listResumeVariantRows(userId),
    listResumeVersions(userId, base.lineage.id, { limit: 30 }),
    listResumeProfileSuggestions(userId).catch(() => []),
    getResumeBuilderEvidenceContext(userId).catch(() => null),
    listApplicationJobDescriptions(userId).catch(() => []),
  ]);
  if (draftResult.error) {
    if (isMissingSchemaError(draftResult.error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Apply pending Resume Builder migrations, including 20260713120708_resume_variant_lifecycle.sql.", 503);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Builder draft could not be loaded.", 503);
  }
  const row = draftResult.data;
  const draftSettings = normalizeBuilderSettings(row?.builder_settings);
  const draftRevision = row ? Number(row.revision) || 0 : 0;
  const variantContext = await freshnessContextForRows(userId, base.version.id, variantRows);
  const currentDraft = row?.status === "active" && row.base_version_id === base.version.id ? {
    id: String(row.id), baseResumeId: String(row.base_resume_id), baseVersionId: String(row.base_version_id), title: String(row.title),
    markdown: String(row.builder_markdown), document: draftDocument(row.document_json, String(row.builder_markdown), base.version.document, draftSettings), settings: draftSettings, hiddenSections: normalizeResumeBuilderHiddenSections(row.hidden_sections), revision: draftRevision, activeVariantId: row.active_variant_id ? String(row.active_variant_id) : null, targetRole: targetRole(row.target_role), updatedAt: String(row.updated_at),
  } satisfies ResumeBuilderDraft : null;
  const currentTargetRole = currentDraft?.targetRole ?? targetRole(base.version.document.basics.headline);
  return {
    baseResumeId: base.lineage.id,
    baseVersionId: base.version.id,
    baseVersionNumber: base.version.versionNumber,
    baseMarkdown: base.markdown,
    baseDocument: base.version.document,
    baseContentHash: base.version.contentHash,
    draft: currentDraft,
    staleDraft: Boolean(row && !currentDraft),
    variants: variantRows.map((variant) => variantSummary(variant, variantContext)),
    versions: versions.items,
    profileSuggestions,
    evidenceContext: evidenceContext?.resumeVersionId === base.version.id ? evidenceContext : null,
    jobTargets: [
      ...buildApplicationJobTargets(base.version.document, applications),
      ...buildPracticeJobTargets(base.version.document, currentTargetRole, 10),
    ],
    revision: draftRevision,
    targetRole: currentTargetRole,
  };
}

export async function recordResumeImprovementEvent(input: {
  userId: string;
  resumeVersionId: string;
  suggestionId: string;
  recommendationId: string;
  outcome: "generated" | "blocked" | "accepted" | "rejected";
  evidenceClaimIds: string[];
}): Promise<void> {
  const supabase = client();
  const version = await supabase.from("resume_versions").select("id, resume_id, version_number").eq("id", input.resumeVersionId).eq("user_id", input.userId).maybeSingle();
  if (version.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Resume improvement audit could not verify the Resume version.", 503);
  if (!version.data) throw new ResumeBuilderError("DRAFT_INVALID", "The Resume version for this improvement was not found.", 404);
  const action = `resume.improvement.${input.outcome}`;
  const details = { suggestionId: input.suggestionId, recommendationId: input.recommendationId, evidenceClaimIds: input.evidenceClaimIds.slice(0, 12) };
  const [audit, event] = await Promise.all([
    supabase.from("resume_audit_log").insert({
      user_id: input.userId,
      actor_type: "user",
      actor_id: input.userId,
      action,
      target_type: "resume_version",
      target_id: input.resumeVersionId,
      purpose: "resume_builder_improvement",
      after_summary: details,
      result: "succeeded",
    }),
    supabase.from("domain_event_outbox").insert({
      event_type: action,
      aggregate_type: "resume",
      aggregate_id: version.data.resume_id,
      aggregate_version: Number(version.data.version_number),
      user_id: input.userId,
      actor: { type: "user", id: input.userId },
      payload: { resumeId: version.data.resume_id, resumeVersionId: input.resumeVersionId, ...details },
    }),
  ]);
  if (audit.error || event.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Resume improvement audit could not be recorded.", 503);
}

async function saveResumeBuilderDraftForBase(
  input: { userId: string; baseVersionId: string; title: string; markdown: string; document?: unknown; identitySnapshot?: unknown; source?: "document" | "markdown"; expectedRevision: number; activeVariantId?: unknown; targetRole?: unknown; settings: unknown; hiddenSections: unknown },
  base: Awaited<ReturnType<typeof currentBase>>,
): Promise<ResumeBuilderDraft> {
  if (base.version.id !== input.baseVersionId) throw new ResumeBuilderError("STALE_BASE_VERSION", "The Base Resume changed. Reload before saving this draft.", 409);
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 100) || "Resume Draft";
  const settings = normalizeBuilderSettings(input.settings);
  const hidden = normalizeResumeBuilderHiddenSections(input.hiddenSections);
  const supabase = client();
  const currentResult = await supabase.from("resume_builder_drafts").select(BUILDER_DRAFT_COLUMNS).eq("user_id", input.userId).eq("base_resume_id", base.lineage.id).maybeSingle();
  if (currentResult.error) {
    if (isMissingSchemaError(currentResult.error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Apply pending Resume Builder migrations, including 20260713120708_resume_variant_lifecycle.sql.", 503);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The draft could not be loaded before saving.", 503);
  }
  const current = currentResult.data;
  const currentRevision = Number(current?.revision) || 0;
  const previousMarkdown = current?.builder_markdown ? String(current.builder_markdown) : base.markdown;
  const previousSettings = normalizeBuilderSettings(current?.builder_settings ?? settings);
  const previousDocument = draftDocument(current?.document_json, previousMarkdown, base.version.document, previousSettings);
  const source = input.source === "document" ? "document" : "markdown";
  let document: CanonicalResumeDocument;
  let markdown: string;
  if (source === "document") {
    if (!validateCanonicalResumeDocument(input.document)) throw new ResumeBuilderError("DRAFT_INVALID", "Structured Resume data does not match the canonical schema.", 400);
    document = reconcileBuilderDocument(previousDocument, input.document);
    markdown = builderDocumentToMarkdown(document).trim();
  } else {
    markdown = input.markdown.replace(/\r\n/g, "\n").trim();
    if (markdown.length < 50 || markdown.length > 120_000) throw new ResumeBuilderError("DRAFT_INVALID", "The draft must contain 50 to 120,000 characters.", 400);
    const parsed = applyBuilderIdentitySnapshot(builderDocument(markdown, base.version.document, settings), input.identitySnapshot);
    document = reconcileBuilderDocument(previousDocument, parsed);
    markdown = builderDocumentToMarkdown(document).trim();
  }
  document = { ...document, presentation: settings };
  const validationErrors = validateBuilderDocument(document);
  if (validationErrors.length) throw new ResumeBuilderError("DRAFT_INVALID", validationErrors[0], 400);
  const requestedRole = typeof input.targetRole === "string" ? input.targetRole.replace(/\s+/g, " ").trim() : "";
  if (requestedRole && (requestedRole.length < 2 || requestedRole.length > 160)) throw new ResumeBuilderError("DRAFT_INVALID", "Target role must contain 2 to 160 characters.", 400);
  const currentActiveVariantId = current?.active_variant_id ? String(current.active_variant_id) : null;
  const activeVariantId = input.activeVariantId === undefined ? currentActiveVariantId : input.activeVariantId === null ? null : typeof input.activeVariantId === "string" ? input.activeVariantId : "";
  if (activeVariantId && !/^[0-9a-f-]{36}$/i.test(activeVariantId)) throw new ResumeBuilderError("DRAFT_INVALID", "The active Resume Variant reference is invalid.", 400);
  if (activeVariantId && activeVariantId !== currentActiveVariantId) {
    const owned = await supabase.from("resume_variants").select("id").eq("id", activeVariantId).eq("user_id", input.userId).neq("status", "archived").maybeSingle();
    if (owned.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The active Resume Variant could not be verified.", 503);
    if (!owned.data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "The active Resume Variant was not found.", 404);
  }
  const normalizedRole = targetRole(requestedRole);
  const unchanged = current
    && String(current.title) === title
    && String(current.builder_markdown) === markdown
    && String(current.base_version_id) === base.version.id
    && targetRole(current.target_role) === normalizedRole
    && (current.active_variant_id ? String(current.active_variant_id) : null) === (activeVariantId || null)
    && isDeepStrictEqual(normalizeBuilderSettings(current.builder_settings), settings)
    && isDeepStrictEqual(normalizeResumeBuilderHiddenSections(current.hidden_sections), hidden)
    && isDeepStrictEqual(draftDocument(current.document_json, String(current.builder_markdown), base.version.document, settings), document);
  if (unchanged) return storedBuilderDraft(current, base.version.document);
  if (input.expectedRevision !== currentRevision) throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed in another tab. Review both drafts before continuing.", 409);
  const nextRevision = currentRevision + 1;
  const values = {
    user_id: input.userId, base_resume_id: base.lineage.id, base_version_id: base.version.id, title,
    builder_markdown: markdown, document_json: document, builder_settings: settings, hidden_sections: hidden,
    target_role: normalizedRole, active_variant_id: activeVariantId || null, revision: nextRevision, status: "active", updated_at: new Date().toISOString(),
  };
  const result = current
    ? await supabase.from("resume_builder_drafts").update(values).eq("id", current.id).eq("user_id", input.userId).eq("revision", currentRevision).select(BUILDER_DRAFT_COLUMNS).maybeSingle()
    : await supabase.from("resume_builder_drafts").insert(values).select(BUILDER_DRAFT_COLUMNS).single();
  if (result.error) {
    if (result.error.code === "23505") throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed in another tab. Reload before saving more changes.", 409);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The draft could not be saved.", 503);
  }
  if (!result.data) throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed in another tab. Reload before saving more changes.", 409);
  return storedBuilderDraft(result.data, base.version.document);
}

export async function saveResumeBuilderDraft(input: { userId: string; baseVersionId: string; title: string; markdown: string; document?: unknown; identitySnapshot?: unknown; source?: "document" | "markdown"; expectedRevision: number; activeVariantId?: unknown; targetRole?: unknown; settings: unknown; hiddenSections: unknown }): Promise<ResumeBuilderDraft> {
  return saveResumeBuilderDraftForBase(input, await currentBase(input.userId));
}

export async function getResumeBuilderDraftForPublish(userId: string, draftId: string, expectedRevision: number): Promise<ResumeBuilderDraft> {
  if (!/^[0-9a-f-]{36}$/i.test(draftId) || !Number.isInteger(expectedRevision) || expectedRevision < 1) {
    throw new ResumeBuilderError("DRAFT_INVALID", "The saved Resume Draft reference is invalid.", 400);
  }
  const base = await currentBase(userId);
  const { data, error } = await client()
    .from("resume_builder_drafts")
    .select("id, base_resume_id, base_version_id, title, builder_markdown, document_json, builder_settings, hidden_sections, target_role, revision, active_variant_id, status, updated_at")
    .eq("id", draftId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (isMissingSchemaError(error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Apply pending Resume Builder migrations, including 20260713120708_resume_variant_lifecycle.sql.", 503);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The saved Resume Draft could not be loaded.", 503);
  }
  if (!data || data.status !== "active") throw new ResumeBuilderError("DRAFT_INVALID", "The saved Resume Draft is unavailable.", 404);
  if (String(data.base_version_id) !== base.version.id) throw new ResumeBuilderError("STALE_BASE_VERSION", "The Base Resume changed. Reload before creating a version.", 409);
  if (Number(data.revision) !== expectedRevision) throw new ResumeBuilderError("DRAFT_CONFLICT", "The Resume Draft changed before publication. Save again and retry.", 409);
  const settings = normalizeBuilderSettings(data.builder_settings);
  const markdown = String(data.builder_markdown);
  return {
    id: String(data.id),
    baseResumeId: String(data.base_resume_id),
    baseVersionId: String(data.base_version_id),
    title: String(data.title),
    markdown,
    document: draftDocument(data.document_json, markdown, base.version.document, settings),
    settings,
    hiddenSections: normalizeResumeBuilderHiddenSections(data.hidden_sections),
    revision: Number(data.revision),
    activeVariantId: data.active_variant_id ? String(data.active_variant_id) : null,
    targetRole: targetRole(data.target_role),
    updatedAt: String(data.updated_at),
  };
}

export async function discardResumeBuilderDraft(userId: string, expectedRevision: number): Promise<void> {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw new ResumeBuilderError("DRAFT_INVALID", "The Resume Draft revision is invalid.", 400);
  }
  const base = await currentBase(userId);
  const supabase = client();
  const current = await supabase.from("resume_builder_drafts")
    .select("id, revision")
    .eq("user_id", userId)
    .eq("base_resume_id", base.lineage.id)
    .maybeSingle();
  if (current.error) {
    if (isMissingSchemaError(current.error)) return;
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The draft could not be loaded before discard.", 503);
  }
  if (!current.data) return;
  const revision = Number(current.data.revision);
  if (revision !== expectedRevision) {
    throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed in another tab. Review both drafts before discarding.", 409);
  }
  const removed = await supabase.from("resume_builder_drafts")
    .delete()
    .eq("id", current.data.id)
    .eq("user_id", userId)
    .eq("revision", revision)
    .select("id")
    .maybeSingle();
  if (removed.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The draft could not be discarded.", 503);
  if (!removed.data) throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed before it could be discarded.", 409);
}

export type ResumeVariantWriteInput = {
  userId: string;
  name: string;
  type: unknown;
  targetRole?: string | null;
  company?: string | null;
  applicationId?: string | null;
  jobTargetSource?: unknown;
  jobDescription?: string | null;
  markdown: string;
  settings: unknown;
  hiddenSections?: unknown;
  activateDraft?: boolean;
  expectedDraftRevision?: number;
  reviewDraft?: boolean;
};

async function prepareResumeVariant(input: ResumeVariantWriteInput, base: Awaited<ReturnType<typeof currentBase>>) {
  const name = input.name.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 100) throw new ResumeBuilderError("DRAFT_INVALID", "Variant name must contain 2 to 100 characters.", 400);
  const markdown = input.markdown.replace(/\r\n/g, "\n").trim();
  if (markdown.length < 50 || markdown.length > 120_000) throw new ResumeBuilderError("DRAFT_INVALID", "Variant content is invalid.", 400);
  const supabase = client();
  let source: ResumeVariantReadinessReport["source"] = input.jobTargetSource === "practice" ? "practice" : "manual";
  let resolvedTargetRole = targetRole(input.targetRole);
  let resolvedCompany = companyName(input.company);
  let jobDescription = typeof input.jobDescription === "string" ? input.jobDescription.replace(/\r\n/g, "\n").trim() : "";
  if (jobDescription.length > 120_000) throw new ResumeBuilderError("DRAFT_INVALID", "The selected job description is too large.", 413);
  if (input.applicationId) {
    const owned = await supabase.from("applications").select("id, company, role_title, jd_text").eq("id", input.applicationId).eq("user_id", input.userId).maybeSingle();
    if (owned.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The selected application could not be verified.", 503);
    if (!owned.data) throw new ResumeBuilderError("APPLICATION_NOT_FOUND", "The selected application was not found.", 404);
    source = "application";
    resolvedTargetRole = targetRole(owned.data.role_title);
    resolvedCompany = String(owned.data.company).replace(/\s+/g, " ").trim().slice(0, 120) || null;
    jobDescription = String(owned.data.jd_text ?? "").replace(/\r\n/g, "\n").trim();
  }
  if (jobDescription.length > 120_000) throw new ResumeBuilderError("DRAFT_INVALID", "The selected job description is too large.", 413);
  const settings = normalizeBuilderSettings(input.settings);
  const variantHiddenSections = normalizeResumeBuilderHiddenSections(input.hiddenSections);
  const document = builderDocument(markdown, base.version.document, settings);
  const parserResult = parseResumeTextDocument(markdown, { source: "builder" });
  if (parserResult.validation.status === "failed") {
    throw new ResumeBuilderError("DRAFT_INVALID", parserResult.validation.issues.find((issue) => issue.severity === "error")?.message ?? "The Resume Variant could not be normalized safely.", 422);
  }
  const { intelligence, jobMatch } = analyzeResumeBuilderDocument({
    parserResult,
    targetRole: resolvedTargetRole,
    jobDescription: jobDescription.length >= 50 ? jobDescription : null,
  });
  const exportVerification = await verifyResumeExports({ document, settings, targetRole: resolvedTargetRole });
  const jobFingerprint = source === "application" ? applicationJobFingerprint({
    company: resolvedCompany ?? "",
    role_title: resolvedTargetRole ?? "",
    jd_text: jobDescription,
  }) : null;
  const tailoringReport = buildResumeVariantReadinessReport({
    source,
    targetRole: resolvedTargetRole,
    company: resolvedCompany,
    applicationId: input.applicationId ?? null,
    sourceContext: { baseVersionId: base.version.id, jobFingerprint },
    resumeQuality: {
      score: intelligence.overallScore.value,
      status: intelligence.overallScore.status,
      confidence: intelligence.overallScore.confidence,
    },
    jobMatch,
    exportVerification,
  });
  return {
    name,
    type: variantType(input.type),
    targetRole: resolvedTargetRole,
    company: resolvedCompany,
    applicationId: input.applicationId ?? null,
    contentPatch: buildResumeVariantPatch(base.markdown, markdown, Object.keys(variantHiddenSections).length ? { hiddenSections: variantHiddenSections } : undefined),
    presentationPatch: buildPresentationPatch(settings, DEFAULT_BUILDER_SETTINGS),
    tailoringReport,
    status: input.reviewDraft ? "draft" as const : tailoringReport.readiness.status === "ready" ? "ready" as const : "draft" as const,
    resumeQualityScore: intelligence.overallScore.value,
    jobFitScore: jobMatch?.score ?? null,
    jobFingerprint,
  };
}

async function linkVariantToApplication(input: {
  userId: string;
  applicationId: string | null;
  variantId: string;
  baseVersionId: string;
  tailoringReport: ResumeVariantReadinessReport;
  resumeQualityScore: number | null;
  jobFitScore: number | null;
}): Promise<boolean> {
  if (!input.applicationId) return true;
  const supabase = client();
  let linked = await supabase
    .from("applications")
    .update({
      resume_variant_id: input.variantId,
      resume_version_id: input.baseVersionId,
      tailoring_report: input.tailoringReport,
      match_score: input.jobFitScore,
      ats_score: input.resumeQualityScore,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.applicationId)
    .eq("user_id", input.userId)
    .select("id")
    .maybeSingle();
  if (linked.error && isMissingSchemaError(linked.error)) {
    linked = await supabase
      .from("applications")
      .update({ resume_variant_id: input.variantId, tailoring_report: input.tailoringReport, updated_at: new Date().toISOString() })
      .eq("id", input.applicationId)
      .eq("user_id", input.userId)
      .select("id")
      .maybeSingle();
  }
  return !linked.error && Boolean(linked.data);
}

async function activateResumeVariantDraft(userId: string, baseResumeId: string, baseVersionId: string, variantId: string, expectedRevision: number | undefined): Promise<void> {
  if (!Number.isInteger(expectedRevision) || Number(expectedRevision) < 0) {
    throw new ResumeBuilderError("DRAFT_INVALID", "A current draft revision is required to activate a Resume Variant.", 400);
  }
  const supabase = client();
  const current = await supabase.from("resume_builder_drafts")
    .select("id, base_version_id, revision, active_variant_id")
    .eq("user_id", userId)
    .eq("base_resume_id", baseResumeId)
    .maybeSingle();
  if (current.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The active Resume Variant could not be checked.", 503);
  if (!current.data) throw new ResumeBuilderError("DRAFT_CONFLICT", "Save the Resume Draft before activating a variant.", 409);
  if (String(current.data.base_version_id) !== baseVersionId) {
    throw new ResumeBuilderError("STALE_BASE_VERSION", "The Base Resume changed. Reload before activating this variant.", 409);
  }
  if (String(current.data.active_variant_id ?? "") === variantId) return;
  const revision = Number(current.data.revision) || 0;
  if (revision !== expectedRevision) throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed in another tab. Reload before activating this variant.", 409);
  const updated = await supabase.from("resume_builder_drafts")
    .update({ active_variant_id: variantId, revision: revision + 1, updated_at: new Date().toISOString() })
    .eq("id", current.data.id)
    .eq("user_id", userId)
    .eq("base_version_id", baseVersionId)
    .eq("revision", revision)
    .select("id")
    .maybeSingle();
  if (updated.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The active Resume Variant could not be saved.", 503);
  if (!updated.data) throw new ResumeBuilderError("DRAFT_CONFLICT", "This draft changed before the variant could be activated.", 409);
}

const VARIANT_SUMMARY_COLUMNS = "id, name, variant_type, target_role, company, base_version_id, application_id, tailoring_report, status, updated_at";

export async function createResumeVariant(input: ResumeVariantWriteInput): Promise<ResumeVariantSummary> {
  const base = await currentBase(input.userId);
  const prepared = await prepareResumeVariant(input, base);
  const supabase = client();
  const { data, error } = await supabase.from("resume_variants").insert({
    user_id: input.userId, base_resume_id: base.lineage.id, base_version_id: base.version.id,
    application_id: prepared.applicationId, name: prepared.name, variant_type: prepared.type,
    target_role: prepared.targetRole, company: prepared.company,
    content_patch: prepared.contentPatch, presentation_patch: prepared.presentationPatch,
    tailoring_report: prepared.tailoringReport, status: prepared.status,
  }).select(VARIANT_SUMMARY_COLUMNS).single();
  if (error || !data) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Variant could not be created.", 503);
  const linked = await linkVariantToApplication({
    userId: input.userId,
    applicationId: prepared.applicationId,
    variantId: String(data.id),
    baseVersionId: base.version.id,
    tailoringReport: prepared.tailoringReport,
    resumeQualityScore: prepared.resumeQualityScore,
    jobFitScore: prepared.jobFitScore,
  });
  if (!linked) {
    await supabase.from("resume_variants").delete().eq("id", data.id).eq("user_id", input.userId);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Variant could not be linked to the selected application.", 503);
  }
  if (input.activateDraft === true) await activateResumeVariantDraft(input.userId, base.lineage.id, base.version.id, String(data.id), input.expectedDraftRevision);
  const context: VariantFreshnessContext = {
    currentBaseVersionId: base.version.id,
    applicationFingerprints: prepared.applicationId && prepared.jobFingerprint ? new Map([[prepared.applicationId, prepared.jobFingerprint]]) : new Map(),
  };
  return variantSummary(data, context);
}

export async function updateResumeVariant(input: ResumeVariantWriteInput & { variantId: string; expectedUpdatedAt: string }): Promise<ResumeVariantSummary> {
  if (!Number.isFinite(Date.parse(input.expectedUpdatedAt))) throw new ResumeBuilderError("DRAFT_INVALID", "The Resume Variant revision is invalid.", 400);
  const base = await currentBase(input.userId);
  const supabase = client();
  const existing = await supabase.from("resume_variants")
    .select("id, application_id, target_role, company, tailoring_report, updated_at")
    .eq("id", input.variantId)
    .eq("user_id", input.userId)
    .neq("status", "archived")
    .maybeSingle();
  if (existing.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Variant could not be loaded for update.", 503);
  if (!existing.data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "Resume Variant not found.", 404);
  if (String(existing.data.updated_at) !== input.expectedUpdatedAt) throw new ResumeBuilderError("VARIANT_CONFLICT", "This Resume Variant changed in another tab. Reopen it before saving.", 409);
  const applicationId = existing.data.application_id ? String(existing.data.application_id) : null;
  const source = variantReportSource(existing.data.tailoring_report);
  const prepared = await prepareResumeVariant({
    ...input,
    applicationId,
    targetRole: applicationId ? targetRole(existing.data.target_role) : input.targetRole,
    company: applicationId ? companyName(existing.data.company) : input.company,
    jobTargetSource: source,
  }, base);
  const updatedAt = new Date().toISOString();
  const { data, error } = await supabase.from("resume_variants").update({
    base_resume_id: base.lineage.id,
    base_version_id: base.version.id,
    name: prepared.name,
    variant_type: prepared.type,
    target_role: prepared.targetRole,
    company: prepared.company,
    content_patch: prepared.contentPatch,
    presentation_patch: prepared.presentationPatch,
    tailoring_report: prepared.tailoringReport,
    status: prepared.status,
    updated_at: updatedAt,
  }).eq("id", input.variantId).eq("user_id", input.userId).eq("updated_at", input.expectedUpdatedAt).select(VARIANT_SUMMARY_COLUMNS).maybeSingle();
  if (error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Variant could not be updated.", 503);
  if (!data) throw new ResumeBuilderError("VARIANT_CONFLICT", "This Resume Variant changed in another tab. Reopen it before saving.", 409);
  const linked = await linkVariantToApplication({
    userId: input.userId,
    applicationId,
    variantId: input.variantId,
    baseVersionId: base.version.id,
    tailoringReport: prepared.tailoringReport,
    resumeQualityScore: prepared.resumeQualityScore,
    jobFitScore: prepared.jobFitScore,
  });
  if (!linked) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The updated Resume Variant could not be synchronized with its application.", 503);
  if (input.activateDraft === true) await activateResumeVariantDraft(input.userId, base.lineage.id, base.version.id, input.variantId, input.expectedDraftRevision);
  const context: VariantFreshnessContext = {
    currentBaseVersionId: base.version.id,
    applicationFingerprints: applicationId && prepared.jobFingerprint ? new Map([[applicationId, prepared.jobFingerprint]]) : new Map(),
  };
  return variantSummary(data, context);
}

async function loadResumeVariant(userId: string, variantId: string) {
  const supabase = client();
  const { data, error } = await supabase.from("resume_variants").select("id, name, variant_type, target_role, company, base_resume_id, base_version_id, application_id, content_patch, presentation_patch, tailoring_report, status, created_at, updated_at").eq("id", variantId).eq("user_id", userId).maybeSingle();
  if (error || !data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "Resume Variant not found.", 404);
  const current = await currentBase(userId);
  const version = String(data.base_version_id) === current.version.id ? current.version : await getResumeVersion(userId, String(data.base_version_id));
  if (!version) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "The variant's Base Resume version is unavailable.", 404);
  const applicationId = data.application_id ? String(data.application_id) : null;
  const application = applicationId ? await getApplication(userId, applicationId) : null;
  const context: VariantFreshnessContext = {
    currentBaseVersionId: current.version.id,
    applicationFingerprints: applicationId && application ? new Map([[applicationId, applicationJobFingerprint(application)]]) : new Map(),
  };
  const baseMarkdown = resumeDocumentToMarkdown(version.document);
  const patch = data.content_patch as ResumeVariantPatch;
  const markdown = applyResumeVariantPatch(baseMarkdown, patch);
  const settings = normalizeBuilderSettings({ ...DEFAULT_BUILDER_SETTINGS, ...(data.presentation_patch as object) });
  const comparison = compareResumeVariant(baseMarkdown, patch);
  const variant = {
    ...variantSummary(data, context), baseResumeId: String(data.base_resume_id), baseVersionNumber: version.versionNumber,
    markdown, document: builderDocument(markdown, version.document, settings), settings,
    hiddenSections: normalizeResumeBuilderHiddenSections(patch.draftContext?.hiddenSections),
    comparison, tailoringReport: data.tailoring_report ?? null, createdAt: String(data.created_at),
    rebasePreview: previewResumeVariantRebase(baseMarkdown, current.markdown, patch),
  };
  return { variant, sourceMarkdown: baseMarkdown, current };
}

export async function getResumeVariant(userId: string, variantId: string) {
  return (await loadResumeVariant(userId, variantId)).variant;
}

export async function restoreResumeVariantToDraft(userId: string, variantId: string, options: { rebase?: boolean; resolutions?: Record<string, ResumeVariantRebaseChoice>; expectedRevision: number }): Promise<ResumeBuilderDraft> {
  const { variant, sourceMarkdown, current } = await loadResumeVariant(userId, variantId);
  if (variant.freshness.status !== "current" && !options.rebase) {
    throw new ResumeBuilderError("VARIANT_STALE", "Review and rebase this Resume Variant before editing it against the current profile.", 409);
  }
  const patch = buildResumeVariantPatch(sourceMarkdown, variant.markdown);
  const rebase = variant.freshness.status === "current" ? null : rebaseResumeVariant({ oldBaseMarkdown: sourceMarkdown, currentBaseMarkdown: current.markdown, patch, resolutions: options.resolutions });
  if (rebase?.unresolved.length) throw new ResumeBuilderError("VARIANT_REBASE_CONFLICT", `Resolve ${rebase.unresolved.length} overlapping Resume change${rebase.unresolved.length === 1 ? "" : "s"} before rebasing.`, 409);
  const merged = rebase?.markdown ?? variant.markdown;
  return saveResumeBuilderDraftForBase({ userId, baseVersionId: current.version.id, title: `${variant.name} Draft`, markdown: merged, settings: variant.settings, hiddenSections: variant.hiddenSections, activeVariantId: variant.id, targetRole: variant.targetRole, expectedRevision: options.expectedRevision }, current);
}

export async function archiveResumeVariant(userId: string, variantId: string): Promise<void> {
  const { data, error } = await client().from("resume_variants").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", variantId).eq("user_id", userId).select("id").maybeSingle();
  if (error || !data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "Resume Variant not found.", 404);
}

export async function markResumeVariantAsDraft(userId: string, variantId: string): Promise<void> {
  const { data, error } = await client().from("resume_variants")
    .update({ status: "draft", updated_at: new Date().toISOString() })
    .eq("id", variantId)
    .eq("user_id", userId)
    .neq("status", "archived")
    .select("id")
    .maybeSingle();
  if (error || !data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "Resume Variant not found.", 404);
}
