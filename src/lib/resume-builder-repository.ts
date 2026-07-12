import "server-only";

import { DEFAULT_BUILDER_SETTINGS, normalizeBuilderSettings, type ResumeBuilderSettings } from "./resume-templates";
import { applyResumeVariantPatch, buildPresentationPatch, buildResumeVariantPatch, compareResumeVariant, type ResumeVariantPatch } from "./resume-variants";
import { getBaseResumeResource, getResumeVersion, listResumeVersions } from "./resume-repository";
import { buildCanonicalResumeDocument, resumeDocumentToMarkdown, type CanonicalResumeDocument } from "./resume-foundation";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import { listResumeProfileSuggestions } from "./profile-sync-repository";

export type ResumeVariantType = "master" | "frontend" | "backend" | "ai" | "internship" | "research" | "company" | "role" | "custom";
export type ResumeBuilderDraft = {
  id: string;
  baseResumeId: string;
  baseVersionId: string;
  title: string;
  markdown: string;
  document: CanonicalResumeDocument;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
  updatedAt: string;
};
export type ResumeVariantSummary = {
  id: string;
  name: string;
  type: ResumeVariantType;
  targetRole: string | null;
  company: string | null;
  baseVersionId: string;
  applicationId: string | null;
  status: "draft" | "ready" | "archived";
  updatedAt: string;
};

export class ResumeBuilderError extends Error {
  constructor(public readonly code: "BASE_RESUME_REQUIRED" | "STALE_BASE_VERSION" | "DRAFT_INVALID" | "VARIANT_NOT_FOUND" | "APPLICATION_NOT_FOUND" | "DEPENDENCY_UNAVAILABLE", message: string, public readonly status: number) {
    super(message);
    this.name = "ResumeBuilderError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Resume Builder storage is unavailable.", 503);
  return supabase;
}

function hiddenSections(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string").slice(0, 30));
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

function variantSummary(row: Record<string, unknown>): ResumeVariantSummary {
  return {
    id: String(row.id), name: String(row.name), type: variantType(row.variant_type),
    targetRole: row.target_role ? String(row.target_role) : null,
    company: row.company ? String(row.company) : null,
    baseVersionId: String(row.base_version_id), applicationId: row.application_id ? String(row.application_id) : null,
    status: row.status as ResumeVariantSummary["status"], updatedAt: String(row.updated_at),
  };
}

export async function listResumeVariants(userId: string, includeArchived = false): Promise<ResumeVariantSummary[]> {
  const supabase = client();
  let query = supabase.from("resume_variants").select("id, name, variant_type, target_role, company, base_version_id, application_id, status, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(100);
  if (!includeArchived) query = query.neq("status", "archived");
  const { data, error } = await query;
  if (error) {
    if (isMissingSchemaError(error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Apply the Resume Builder migration.", 503);
    throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "Resume variants could not be loaded.", 503);
  }
  return (data ?? []).map((row) => variantSummary(row));
}

export async function getResumeBuilderState(userId: string) {
  const base = await currentBase(userId);
  const supabase = client();
  const [draftResult, variants, versions, profileSuggestions] = await Promise.all([
    supabase.from("resume_builder_drafts").select("id, base_resume_id, base_version_id, title, builder_markdown, builder_settings, hidden_sections, status, updated_at").eq("user_id", userId).eq("base_resume_id", base.lineage.id).maybeSingle(),
    listResumeVariants(userId),
    listResumeVersions(userId, base.lineage.id, { limit: 30 }),
    listResumeProfileSuggestions(userId).catch(() => []),
  ]);
  if (draftResult.error && !isMissingSchemaError(draftResult.error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Builder draft could not be loaded.", 503);
  const row = draftResult.data;
  const draftSettings = normalizeBuilderSettings(row?.builder_settings);
  const currentDraft = row?.status === "active" && row.base_version_id === base.version.id ? {
    id: String(row.id), baseResumeId: String(row.base_resume_id), baseVersionId: String(row.base_version_id), title: String(row.title),
    markdown: String(row.builder_markdown), document: builderDocument(String(row.builder_markdown), base.version.document, draftSettings), settings: draftSettings, hiddenSections: hiddenSections(row.hidden_sections), updatedAt: String(row.updated_at),
  } satisfies ResumeBuilderDraft : null;
  return {
    baseResumeId: base.lineage.id,
    baseVersionId: base.version.id,
    baseVersionNumber: base.version.versionNumber,
    baseMarkdown: base.markdown,
    baseDocument: base.version.document,
    baseContentHash: base.version.contentHash,
    draft: currentDraft,
    staleDraft: Boolean(row && !currentDraft),
    variants,
    versions: versions.items,
    profileSuggestions,
  };
}

async function saveResumeBuilderDraftForBase(
  input: { userId: string; baseVersionId: string; title: string; markdown: string; settings: unknown; hiddenSections: unknown },
  base: Awaited<ReturnType<typeof currentBase>>,
): Promise<ResumeBuilderDraft> {
  if (base.version.id !== input.baseVersionId) throw new ResumeBuilderError("STALE_BASE_VERSION", "The Base Resume changed. Reload before saving this draft.", 409);
  const markdown = input.markdown.replace(/\r\n/g, "\n").trim();
  if (markdown.length < 50 || markdown.length > 120_000) throw new ResumeBuilderError("DRAFT_INVALID", "The draft must contain 50 to 120,000 characters.", 400);
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 100) || "Resume Draft";
  const settings = normalizeBuilderSettings(input.settings);
  const hidden = hiddenSections(input.hiddenSections);
  const supabase = client();
  const { data, error } = await supabase.from("resume_builder_drafts").upsert({
    user_id: input.userId, base_resume_id: base.lineage.id, base_version_id: base.version.id, title,
    builder_markdown: markdown, builder_settings: settings, hidden_sections: hidden, status: "active", updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,base_resume_id" }).select("id, base_resume_id, base_version_id, title, builder_markdown, builder_settings, hidden_sections, updated_at").single();
  if (error || !data) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The draft could not be saved.", 503);
  return { id: String(data.id), baseResumeId: String(data.base_resume_id), baseVersionId: String(data.base_version_id), title: String(data.title), markdown: String(data.builder_markdown), document: builderDocument(String(data.builder_markdown), base.version.document, settings), settings: normalizeBuilderSettings(data.builder_settings), hiddenSections: hiddenSections(data.hidden_sections), updatedAt: String(data.updated_at) };
}

export async function saveResumeBuilderDraft(input: { userId: string; baseVersionId: string; title: string; markdown: string; settings: unknown; hiddenSections: unknown }): Promise<ResumeBuilderDraft> {
  return saveResumeBuilderDraftForBase(input, await currentBase(input.userId));
}

export async function discardResumeBuilderDraft(userId: string): Promise<void> {
  const base = await currentBase(userId);
  const { error } = await client().from("resume_builder_drafts").delete().eq("user_id", userId).eq("base_resume_id", base.lineage.id);
  if (error && !isMissingSchemaError(error)) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The draft could not be discarded.", 503);
}

export async function createResumeVariant(input: { userId: string; name: string; type: unknown; targetRole?: string | null; company?: string | null; applicationId?: string | null; markdown: string; settings: unknown; tailoringReport?: unknown }): Promise<ResumeVariantSummary> {
  const base = await currentBase(input.userId);
  const name = input.name.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 100) throw new ResumeBuilderError("DRAFT_INVALID", "Variant name must contain 2 to 100 characters.", 400);
  const markdown = input.markdown.replace(/\r\n/g, "\n").trim();
  if (markdown.length < 50 || markdown.length > 120_000) throw new ResumeBuilderError("DRAFT_INVALID", "Variant content is invalid.", 400);
  const supabase = client();
  if (input.applicationId) {
    const owned = await supabase.from("applications").select("id").eq("id", input.applicationId).eq("user_id", input.userId).maybeSingle();
    if (owned.error) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The selected application could not be verified.", 503);
    if (!owned.data) throw new ResumeBuilderError("APPLICATION_NOT_FOUND", "The selected application was not found.", 404);
  }
  const settings = normalizeBuilderSettings(input.settings);
  const { data, error } = await supabase.from("resume_variants").insert({
    user_id: input.userId, base_resume_id: base.lineage.id, base_version_id: base.version.id,
    application_id: input.applicationId ?? null, name, variant_type: variantType(input.type),
    target_role: input.targetRole?.trim().slice(0, 80) || null, company: input.company?.trim().slice(0, 120) || null,
    content_patch: buildResumeVariantPatch(base.markdown, markdown), presentation_patch: buildPresentationPatch(settings, DEFAULT_BUILDER_SETTINGS),
    tailoring_report: input.tailoringReport ?? null, status: "ready",
  }).select("id, name, variant_type, target_role, company, base_version_id, application_id, status, updated_at").single();
  if (error || !data) throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Variant could not be created.", 503);
  if (input.applicationId) {
    const linked = await supabase
      .from("applications")
      .update({ resume_variant_id: data.id, tailoring_report: input.tailoringReport ?? null, updated_at: new Date().toISOString() })
      .eq("id", input.applicationId)
      .eq("user_id", input.userId)
      .select("id")
      .maybeSingle();
    if (linked.error || !linked.data) {
      await supabase.from("resume_variants").delete().eq("id", data.id).eq("user_id", input.userId);
      throw new ResumeBuilderError("DEPENDENCY_UNAVAILABLE", "The Resume Variant could not be linked to the selected application.", 503);
    }
  }
  return variantSummary(data);
}

async function loadResumeVariant(userId: string, variantId: string) {
  const supabase = client();
  const { data, error } = await supabase.from("resume_variants").select("id, name, variant_type, target_role, company, base_resume_id, base_version_id, application_id, content_patch, presentation_patch, tailoring_report, status, created_at, updated_at").eq("id", variantId).eq("user_id", userId).maybeSingle();
  if (error || !data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "Resume Variant not found.", 404);
  const version = await getResumeVersion(userId, String(data.base_version_id));
  if (!version) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "The variant's Base Resume version is unavailable.", 404);
  const baseMarkdown = resumeDocumentToMarkdown(version.document);
  const patch = data.content_patch as ResumeVariantPatch;
  const markdown = applyResumeVariantPatch(baseMarkdown, patch);
  const settings = normalizeBuilderSettings({ ...DEFAULT_BUILDER_SETTINGS, ...(data.presentation_patch as object) });
  const variant = {
    ...variantSummary(data), baseResumeId: String(data.base_resume_id), baseVersionNumber: version.versionNumber,
    markdown, document: builderDocument(markdown, version.document, settings), settings,
    comparison: compareResumeVariant(baseMarkdown, patch), tailoringReport: data.tailoring_report ?? null, createdAt: String(data.created_at),
  };
  return { variant, sourceMarkdown: baseMarkdown };
}

export async function getResumeVariant(userId: string, variantId: string) {
  return (await loadResumeVariant(userId, variantId)).variant;
}

export async function restoreResumeVariantToDraft(userId: string, variantId: string): Promise<ResumeBuilderDraft> {
  const { variant, sourceMarkdown } = await loadResumeVariant(userId, variantId);
  const current = await currentBase(userId);
  const patch = buildResumeVariantPatch(sourceMarkdown, variant.markdown);
  const merged = applyResumeVariantPatch(current.markdown, patch);
  return saveResumeBuilderDraftForBase({ userId, baseVersionId: current.version.id, title: `${variant.name} Draft`, markdown: merged, settings: variant.settings, hiddenSections: {} }, current);
}

export async function archiveResumeVariant(userId: string, variantId: string): Promise<void> {
  const { data, error } = await client().from("resume_variants").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", variantId).eq("user_id", userId).select("id").maybeSingle();
  if (error || !data) throw new ResumeBuilderError("VARIANT_NOT_FOUND", "Resume Variant not found.", 404);
}
