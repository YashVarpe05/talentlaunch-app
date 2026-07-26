import "server-only";
import { randomUUID } from "node:crypto";
import { buildCanonicalResumeDocument, normalizeCanonicalResumeDocument, type CanonicalResumeDocument, type ResumeCreationReason } from "./resume-foundation";
import type { ResumeParseEnvelope } from "./resume-parser-types";
import type { ValidatedResumeUpload } from "./resume-upload-security";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export class ResumeFoundationUnavailableError extends Error {
  constructor() {
    super("Resume Foundation migration is not applied.");
    this.name = "ResumeFoundationUnavailableError";
  }
}

export class ResumeRepositoryError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "ResumeRepositoryError";
  }
}

export type ResumeLineage = {
  id: string;
  userId: string;
  kind: "base" | "tailored";
  title: string;
  status: "active" | "archived" | "deleted";
  currentVersionId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ResumeFileRecord = {
  id: string;
  originalName: string | null;
  detectedMime: string;
  byteSize: number | null;
  securityStatus: string;
  createdAt: string;
};

export type ResumeVersionResource = {
  id: string;
  resumeId: string;
  versionNumber: number;
  status: string;
  documentSchemaVersion: string;
  document: CanonicalResumeDocument;
  documentText: string;
  documentHash: string;
  contentHash: string;
  sourceFileId: string | null;
  parentVersionId: string | null;
  restoredFromVersionId: string | null;
  creationReason: string;
  parser: { name: string | null; version: string | null };
  normalizerVersion: string;
  validationSummary: Record<string, unknown>;
  createdAt: string;
  readyAt: string | null;
  sourceFile: ResumeFileRecord | null;
};

export type ResumeVersionSummary = Omit<ResumeVersionResource, "document" | "documentText">;

export type ResumeResource = ResumeLineage & {
  currentVersion: ResumeVersionSummary | null;
};

export type PublishResumeVersionInput = {
  userId: string;
  actorId: string;
  resumeId: string;
  versionId: string;
  fileId: string | null;
  filePath: string | null;
  upload: ValidatedResumeUpload | null;
  document: CanonicalResumeDocument;
  documentText: string;
  documentHash: string;
  contentHash: string;
  creationReason: ResumeCreationReason;
  validationSummary: Record<string, unknown>;
  legacyReport: unknown;
  overallScore: number | null;
  targetRole: string | null;
  links: unknown;
  githubScan: unknown;
  linkedinScan: unknown;
  uploadSessionId?: string | null;
  requestId?: string | null;
};

export type PublishedResumeVersion = {
  resumeId: string;
  versionId: string;
  versionNumber: number;
  fileId: string | null;
  uploadedAt: string;
  timelineEventId: string;
  documentHash: string;
  contentHash: string;
};

export type ResumeUploadSession = {
  id: string;
  userId: string;
  resumeId: string;
  fileId: string;
  versionId: string;
  intent: "create_base" | "update_base";
  expectedName: string;
  safeName: string;
  expectedMime: string;
  expectedBytes: number;
  expectedHash: string | null;
  bucket: string;
  objectPath: string;
  status: "pending" | "processing" | "completed" | "rejected" | "expired";
  completionIdempotencyKey: string | null;
  errorCode: string | null;
  errorSummary: string | null;
  expiresAt: string;
  signedUploadExpiresAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ResumeUploadDeletionTarget = {
  id: string;
  objectPath: string;
  expectedMime: string;
  signedUploadExpiresAt: string;
};

export type ResumeTimelineItem = {
  id: string;
  eventType: string;
  occurredAt: string;
  effectiveAt: string | null;
  sourceType: string;
  sourceId: string | null;
  title: string;
  summary: string | null;
  metadata: Record<string, unknown>;
};

type DbError = { code?: string; message?: string } | null;

function foundationUnavailable(error: DbError): boolean {
  const message = error?.message?.toLowerCase() ?? "";
  return isMissingSchemaError(error) || message.includes("publish_base_resume_version") || message.includes("restore_resume_version");
}

function requireClient() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new ResumeFoundationUnavailableError();
  return supabase;
}

function fail(error: DbError, code = "DEPENDENCY_UNAVAILABLE"): never {
  if (foundationUnavailable(error)) throw new ResumeFoundationUnavailableError();
  throw new ResumeRepositoryError(code, "The resume data store could not complete the request.");
}

type LineageRow = {
  id: string;
  user_id: string;
  kind: "base" | "tailored";
  title: string | null;
  status: "active" | "archived" | "deleted";
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
};

type FileRow = {
  id: string;
  original_name: string | null;
  detected_mime: string;
  byte_size: number | null;
  security_status: string;
  created_at: string;
};

type VersionRow = {
  id: string;
  resume_id: string;
  version_number: number;
  status: string;
  document_schema_version: string;
  document_json: unknown;
  document_text: string;
  document_hash: string;
  content_hash: string;
  source_file_id: string | null;
  parent_version_id: string | null;
  restored_from_version_id: string | null;
  creation_reason: string;
  parser_name: string | null;
  parser_version: string | null;
  normalizer_version: string;
  validation_summary: Record<string, unknown> | null;
  created_at: string;
  ready_at: string | null;
};

function lineageResource(row: LineageRow): ResumeLineage {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    title: row.title || (row.kind === "base" ? "Base Resume" : "Resume"),
    status: row.status,
    currentVersionId: row.current_version_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function fileResource(row: FileRow | null): ResumeFileRecord | null {
  return row
    ? {
        id: row.id,
        originalName: row.original_name,
        detectedMime: row.detected_mime,
        byteSize: row.byte_size,
        securityStatus: row.security_status,
        createdAt: row.created_at,
      }
    : null;
}

function versionResource(row: VersionRow, file: FileRow | null): ResumeVersionResource {
  let document: CanonicalResumeDocument;
  try {
    document = normalizeCanonicalResumeDocument(row.document_json);
  } catch {
    document = buildCanonicalResumeDocument(row.document_text, {
      documentId: row.id,
      importedAt: row.ready_at ?? row.created_at,
      source: "migration",
    }).document;
  }
  return {
    id: row.id,
    resumeId: row.resume_id,
    versionNumber: Number(row.version_number),
    status: row.status,
    documentSchemaVersion: row.document_schema_version,
    document,
    documentText: row.document_text,
    documentHash: row.document_hash,
    contentHash: row.content_hash,
    sourceFileId: row.source_file_id,
    parentVersionId: row.parent_version_id,
    restoredFromVersionId: row.restored_from_version_id,
    creationReason: row.creation_reason,
    parser: { name: row.parser_name, version: row.parser_version },
    normalizerVersion: row.normalizer_version,
    validationSummary: row.validation_summary ?? {},
    createdAt: row.created_at,
    readyAt: row.ready_at,
    sourceFile: fileResource(file),
  };
}

async function loadFiles(userId: string, fileIds: string[]): Promise<Map<string, FileRow>> {
  if (!fileIds.length) return new Map();
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resume_files")
    .select("id, original_name, detected_mime, byte_size, security_status, created_at")
    .eq("user_id", userId)
    .in("id", fileIds);
  if (error) fail(error);
  return new Map(((data ?? []) as FileRow[]).map((row) => [row.id, row]));
}

export async function getOrCreateBaseResumeLineage(userId: string, actorId: string): Promise<ResumeLineage> {
  const supabase = requireClient();
  const select = () => supabase
    .from("resumes")
    .select("id, user_id, kind, title, status, current_version_id, created_at, updated_at")
    .eq("user_id", userId)
    .eq("kind", "base")
    .is("deleted_at", null)
    .maybeSingle();
  const existing = await select();
  if (existing.error) fail(existing.error);
  if (existing.data) return lineageResource(existing.data as LineageRow);

  const id = randomUUID();
  const { data, error } = await supabase
    .from("resumes")
    .insert({ id, user_id: userId, kind: "base", title: "Base Resume", status: "active", created_by_actor_id: actorId })
    .select("id, user_id, kind, title, status, current_version_id, created_at, updated_at")
    .single();
  if (!error && data) return lineageResource(data as LineageRow);
  if (foundationUnavailable(error)) fail(error);
  if (error?.code === "23505") {
    const concurrent = await select();
    if (concurrent.data) return lineageResource(concurrent.data as LineageRow);
  }
  fail(error);
}

export async function removeEmptyResumeLineage(userId: string, resumeId: string): Promise<void> {
  const supabase = requireClient();
  await supabase.from("resumes").delete().eq("id", resumeId).eq("user_id", userId).is("current_version_id", null).eq("kind", "base");
}

export async function publishBaseResumeVersion(input: PublishResumeVersionInput): Promise<PublishedResumeVersion> {
  const supabase = requireClient();
  const file = input.upload;
  const { data, error } = await supabase.rpc("publish_base_resume_version", {
    p_user_id: input.userId,
    p_actor_id: input.actorId,
    p_resume_id: input.resumeId,
    p_version_id: input.versionId,
    p_file_id: input.fileId,
    p_file_path: input.filePath,
    p_original_name: file?.originalName ?? null,
    p_safe_name: file?.safeName ?? "resume",
    p_declared_mime: file?.declaredMime ?? null,
    p_detected_mime: file?.detectedMime ?? null,
    p_extension: file?.extension ?? null,
    p_file_size: file?.byteSize ?? null,
    p_file_sha256: file?.sha256 ?? null,
    p_document_schema_version: input.document.schemaVersion,
    p_document_json: input.document,
    p_document_text: input.documentText,
    p_document_hash: input.documentHash,
    p_content_hash: input.contentHash,
    p_creation_reason: input.creationReason,
    p_parser_name: input.document.metadata.parser.name,
    p_parser_version: input.document.metadata.parser.version,
    p_normalizer_version: input.document.metadata.normalizerVersion,
    p_validation_summary: input.validationSummary,
    p_legacy_parsed_data: input.document,
    p_legacy_report: input.legacyReport,
    p_overall_score: input.overallScore,
    p_target_role: input.targetRole,
    p_links: input.links,
    p_github_scan: input.githubScan,
    p_linkedin_scan: input.linkedinScan,
    p_upload_session_id: input.uploadSessionId ?? null,
    p_request_id: input.requestId ?? null,
  }).single();
  if (error || !data) fail(error);
  const row = data as Record<string, unknown>;
  return {
    resumeId: String(row.resume_id),
    versionId: String(row.version_id),
    versionNumber: Number(row.version_number),
    fileId: row.file_id ? String(row.file_id) : null,
    uploadedAt: String(row.uploaded_at),
    timelineEventId: String(row.timeline_event_id),
    documentHash: String(row.document_hash),
    contentHash: String(row.content_hash),
  };
}

export async function createResumeUploadSessionRow(input: {
  id: string;
  userId: string;
  resumeId: string;
  fileId: string;
  versionId: string;
  intent: "create_base" | "update_base";
  expectedName: string;
  safeName: string;
  expectedMime: string;
  expectedBytes: number;
  expectedHash: string | null;
  objectPath: string;
  expiresAt: string;
  signedUploadExpiresAt: string;
}): Promise<ResumeUploadSession> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resume_upload_sessions")
    .insert({
      id: input.id,
      user_id: input.userId,
      resume_id: input.resumeId,
      file_id: input.fileId,
      version_id: input.versionId,
      intent: input.intent,
      expected_name: input.expectedName,
      safe_name: input.safeName,
      expected_mime: input.expectedMime,
      expected_bytes: input.expectedBytes,
      expected_hash: input.expectedHash,
      object_path: input.objectPath,
      expires_at: input.expiresAt,
      signed_upload_expires_at: input.signedUploadExpiresAt,
    })
    .select("*")
    .single();
  if (error || !data) fail(error);
  return uploadSessionResource(data as Record<string, unknown>);
}

function uploadSessionResource(row: Record<string, unknown>): ResumeUploadSession {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    resumeId: String(row.resume_id),
    fileId: String(row.file_id),
    versionId: String(row.version_id),
    intent: row.intent as ResumeUploadSession["intent"],
    expectedName: String(row.expected_name),
    safeName: String(row.safe_name),
    expectedMime: String(row.expected_mime),
    expectedBytes: Number(row.expected_bytes),
    expectedHash: row.expected_hash ? String(row.expected_hash) : null,
    bucket: String(row.bucket),
    objectPath: String(row.object_path),
    status: row.status as ResumeUploadSession["status"],
    completionIdempotencyKey: row.completion_idempotency_key ? String(row.completion_idempotency_key) : null,
    errorCode: row.error_code ? String(row.error_code) : null,
    errorSummary: row.error_summary ? String(row.error_summary) : null,
    expiresAt: String(row.expires_at),
    signedUploadExpiresAt: String(row.signed_upload_expires_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function getResumeUploadSession(userId: string, sessionId: string): Promise<ResumeUploadSession | null> {
  const supabase = requireClient();
  const { data, error } = await supabase.from("resume_upload_sessions").select("*").eq("id", sessionId).eq("user_id", userId).maybeSingle();
  if (error) fail(error);
  return data ? uploadSessionResource(data as Record<string, unknown>) : null;
}

export async function listResumeUploadDeletionTargets(
  userId: string,
  input: { afterId?: string | null; limit?: number } = {},
): Promise<ResumeUploadDeletionTarget[]> {
  const requestedLimit = Number.isFinite(input.limit) ? Number(input.limit) : 100;
  const limit = Math.max(1, Math.min(requestedLimit, 100));
  const supabase = requireClient();
  let query = supabase
    .from("resume_upload_sessions")
    .select("id, object_path, expected_mime, signed_upload_expires_at")
    .eq("user_id", userId)
    .order("id", { ascending: true })
    .limit(limit);
  if (input.afterId) query = query.gt("id", input.afterId);
  const { data, error } = await query;
  if (error) fail(error);
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    objectPath: String(row.object_path),
    expectedMime: String(row.expected_mime),
    signedUploadExpiresAt: String(row.signed_upload_expires_at),
  }));
}

export async function claimResumeUploadSession(userId: string, sessionId: string, idempotencyKey: string): Promise<boolean> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resume_upload_sessions")
    .update({ status: "processing", completion_idempotency_key: idempotencyKey, updated_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .eq("status", "pending")
    .is("completion_idempotency_key", null)
    .select("id")
    .maybeSingle();
  if (error) fail(error);
  return Boolean(data?.id);
}

export async function reclaimResumeUploadSession(
  userId: string,
  sessionId: string,
  idempotencyKey: string,
  staleBefore: string,
): Promise<boolean> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resume_upload_sessions")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .eq("status", "processing")
    .eq("completion_idempotency_key", idempotencyKey)
    .lt("updated_at", staleBefore)
    .select("id")
    .maybeSingle();
  if (error) fail(error);
  return Boolean(data?.id);
}

export async function failResumeUploadSession(userId: string, sessionId: string, status: "rejected" | "expired", code: string, summary: string): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase
    .from("resume_upload_sessions")
    .update({ status, error_code: code, error_summary: summary.slice(0, 240), updated_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .neq("status", "completed");
  if (error) fail(error);
}

export async function getResumeResource(userId: string, resumeId: string): Promise<ResumeResource | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resumes")
    .select("id, user_id, kind, title, status, current_version_id, created_at, updated_at")
    .eq("id", resumeId)
    .eq("user_id", userId)
    .not("kind", "is", null)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  const lineage = lineageResource(data as LineageRow);
  const currentVersion = lineage.currentVersionId ? await getResumeVersion(userId, lineage.currentVersionId) : null;
  return { ...lineage, currentVersion: currentVersion ? versionSummary(currentVersion) : null };
}

export async function getBaseResumeResource(userId: string): Promise<ResumeResource | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resumes")
    .select("id")
    .eq("user_id", userId)
    .eq("kind", "base")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) fail(error);
  return data?.id ? getResumeResource(userId, String(data.id)) : null;
}

export async function getResumeVersion(userId: string, versionId: string): Promise<ResumeVersionResource | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resume_versions")
    .select("id, resume_id, version_number, status, document_schema_version, document_json, document_text, document_hash, content_hash, source_file_id, parent_version_id, restored_from_version_id, creation_reason, parser_name, parser_version, normalizer_version, validation_summary, created_at, ready_at")
    .eq("id", versionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  const row = data as VersionRow;
  const files = await loadFiles(userId, row.source_file_id ? [row.source_file_id] : []);
  return versionResource(row, row.source_file_id ? files.get(row.source_file_id) ?? null : null);
}

export function versionSummary(version: ResumeVersionResource): ResumeVersionSummary {
  const summary = { ...version } as Partial<ResumeVersionResource>;
  delete summary.document;
  delete summary.documentText;
  return summary as ResumeVersionSummary;
}

export async function listResumeVersions(userId: string, resumeId: string, input: { limit?: number; cursor?: string | null } = {}): Promise<{ items: ResumeVersionSummary[]; nextCursor: string | null; hasMore: boolean }> {
  const supabase = requireClient();
  const requestedLimit = Number.isFinite(input.limit) ? Number(input.limit) : 20;
  const limit = Math.max(1, Math.min(requestedLimit, 50));
  const cursor = input.cursor && /^\d+$/.test(input.cursor) ? Number(input.cursor) : null;
  let query = supabase
    .from("resume_versions")
    .select("id, resume_id, version_number, status, document_schema_version, document_json, document_text, document_hash, content_hash, source_file_id, parent_version_id, restored_from_version_id, creation_reason, parser_name, parser_version, normalizer_version, validation_summary, created_at, ready_at")
    .eq("user_id", userId)
    .eq("resume_id", resumeId)
    .order("version_number", { ascending: false })
    .limit(limit + 1);
  if (cursor) query = query.lt("version_number", cursor);
  const { data, error } = await query;
  if (error) fail(error);
  const rows = (data ?? []) as VersionRow[];
  const page = rows.slice(0, limit);
  const files = await loadFiles(userId, [...new Set(page.map((row) => row.source_file_id).filter((id): id is string => Boolean(id)))]);
  const items = page.map((row) => versionSummary(versionResource(row, row.source_file_id ? files.get(row.source_file_id) ?? null : null)));
  return { items, nextCursor: rows.length > limit ? String(page.at(-1)?.version_number ?? "") : null, hasMore: rows.length > limit };
}

type TimelineCursor = { occurredAt: string; id: string };

export function encodeTimelineCursor(cursor: TimelineCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeTimelineCursor(value?: string | null): TimelineCursor | null {
  if (!value || value.length > 500) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<TimelineCursor>;
    if (!parsed.occurredAt || !parsed.id || Number.isNaN(Date.parse(parsed.occurredAt)) || !/^[0-9a-f-]{36}$/i.test(parsed.id)) return null;
    return { occurredAt: new Date(parsed.occurredAt).toISOString(), id: parsed.id };
  } catch {
    return null;
  }
}

export async function listResumeTimeline(userId: string, input: { limit?: number; cursor?: string | null } = {}): Promise<{ items: ResumeTimelineItem[]; nextCursor: string | null; hasMore: boolean }> {
  const supabase = requireClient();
  const requestedLimit = Number.isFinite(input.limit) ? Number(input.limit) : 20;
  const limit = Math.max(1, Math.min(requestedLimit, 50));
  const cursor = decodeTimelineCursor(input.cursor);
  let query = supabase
    .from("career_timeline_events")
    .select("id, event_type, occurred_at, effective_at, source_type, source_id, title, summary, metadata")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (cursor) query = query.or(`occurred_at.lt.${cursor.occurredAt},and(occurred_at.eq.${cursor.occurredAt},id.lt.${cursor.id})`);
  const { data, error } = await query;
  if (error) fail(error);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const page = rows.slice(0, limit);
  const items = page.map((row) => ({
    id: String(row.id),
    eventType: String(row.event_type),
    occurredAt: String(row.occurred_at),
    effectiveAt: row.effective_at ? String(row.effective_at) : null,
    sourceType: String(row.source_type),
    sourceId: row.source_id ? String(row.source_id) : null,
    title: String(row.title),
    summary: row.summary ? String(row.summary) : null,
    metadata: (row.metadata as Record<string, unknown> | null) ?? {},
  }));
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? encodeTimelineCursor({ occurredAt: last.occurredAt, id: last.id }) : null, hasMore: rows.length > limit };
}

export async function getOwnedResumeFile(userId: string, fileId: string): Promise<(ResumeFileRecord & { objectPath: string }) | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from("resume_files")
    .select("id, original_name, detected_mime, byte_size, security_status, created_at, object_path")
    .eq("id", fileId)
    .eq("user_id", userId)
    .eq("security_status", "clean")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  return { ...fileResource(data as FileRow)!, objectPath: String(data.object_path) };
}

export async function restoreResumeVersion(
  userId: string,
  actorId: string,
  sourceVersionId: string,
  requestId?: string | null,
  idempotencyKey?: string | null,
): Promise<PublishedResumeVersion> {
  const supabase = requireClient();
  const newVersionId = randomUUID();
  const { data, error } = await supabase.rpc("restore_resume_version", {
    p_user_id: userId,
    p_actor_id: actorId,
    p_source_version_id: sourceVersionId,
    p_new_version_id: newVersionId,
    p_request_id: requestId ?? null,
    p_idempotency_key: idempotencyKey ?? null,
  }).single();
  if (error || !data) {
    if (error?.message?.includes("RESUME_VERSION_NOT_READY")) throw new ResumeRepositoryError("RESUME_VERSION_NOT_READY", "The selected resume version is not ready to restore.");
    if (error?.message?.includes("IDEMPOTENCY_KEY_REUSED")) throw new ResumeRepositoryError("RESUME_VERSION_CONFLICT", "The Idempotency-Key was already used for another resume version.");
    fail(error);
  }
  const row = data as Record<string, unknown>;
  return {
    resumeId: String(row.resume_id),
    versionId: String(row.version_id),
    versionNumber: Number(row.version_number),
    fileId: null,
    uploadedAt: String(row.uploaded_at),
    timelineEventId: String(row.timeline_event_id),
    documentHash: String(row.document_hash),
    contentHash: String(row.content_hash),
  };
}

export async function saveResumeParseResult(input: {
  userId: string;
  resumeId: string;
  resumeVersionId: string;
  sourceFileId: string | null;
  result: ResumeParseEnvelope<CanonicalResumeDocument>;
}): Promise<boolean> {
  const supabase = requireClient();
  const result = input.result;
  if (!result.documentHash || !result.contentHash) {
    throw new ResumeRepositoryError("PARSER_RESULT_HASH_MISSING", "The parser result is missing canonical hashes.");
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { error } = await supabase.from("resume_parse_results").insert({
      id: result.parseResultId,
      user_id: input.userId,
      resume_id: input.resumeId,
      resume_version_id: input.resumeVersionId,
      source_file_id: input.sourceFileId,
      parser_schema_version: result.parserSchemaVersion,
      canonical_schema_version: result.canonicalSchemaVersion,
      status: result.status,
      file_hash: result.fileHash,
      document_hash: result.documentHash,
      content_hash: result.contentHash,
      pipeline_manifest: result.pipelineManifest,
      route_summary: result.routeSummary,
      field_provenance: result.fieldProvenance,
      entities: result.entities,
      timeline: result.timeline,
      sections: result.sections,
      validation: result.validation,
      confidence: result.confidence,
      ambiguities: result.ambiguities,
      dir_json: result.dir,
      started_at: result.createdAt,
      completed_at: result.completedAt,
    });
    if (!error) return true;
    if (error.code === "23505") {
      const existing = await supabase.from("resume_parse_results").select("id").eq("resume_version_id", input.resumeVersionId).eq("user_id", input.userId).maybeSingle();
      if (!existing.error && existing.data?.id === result.parseResultId) return true;
      throw new ResumeRepositoryError("PARSER_RESULT_CONFLICT", "This resume version already has a different parser result.");
    }
    if (isMissingSchemaError(error)) return false;
    if (attempt === 2) throw new ResumeRepositoryError("PARSER_RESULT_PERSIST_FAILED", "The parser result could not be persisted.");
    await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
  }
  return false;
}
