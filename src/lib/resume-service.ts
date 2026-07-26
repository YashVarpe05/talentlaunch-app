import "server-only";
import { randomUUID } from "node:crypto";
import { buildCanonicalResumeDocument, hashCanonicalResume, type ResumeCreationReason } from "./resume-foundation";
import {
  normalizeResumeDocument,
  parseResumeFile,
  parseResumeTextDocument,
} from "./resume-parser";
import type { ExtractedResumeDocument, ResumeParseEnvelope } from "./resume-parser-types";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { extractResumeProfileLinks } from "./resume-links";
import {
  ResumeFoundationUnavailableError,
  ResumeRepositoryError,
  claimResumeUploadSession,
  createResumeUploadSessionRow,
  failResumeUploadSession,
  getBaseResumeResource,
  getOrCreateBaseResumeLineage,
  reclaimResumeUploadSession,
  getResumeUploadSession,
  getResumeVersion,
  publishBaseResumeVersion,
  removeEmptyResumeLineage,
  saveResumeParseResult,
  type PublishedResumeVersion,
  type ResumeResource,
  type ResumeUploadSession,
  type ResumeVersionSummary,
} from "./resume-repository";
import {
  RESUME_SIGNED_UPLOAD_PROTECTION_MS,
  createResumeSignedUploadTarget,
  downloadResumeFile,
  moveResumeFile,
  removeResumeFiles,
  storeResumeFileAtPath,
} from "./resume-storage";
import {
  ResumeUploadError,
  validateResumeUpload,
  validateResumeUploadDeclaration,
  type ValidatedResumeUpload,
} from "./resume-upload-security";
import { getSupabaseAdmin } from "./supabase/admin";
import { reconcileBuilderDocument, validateBuilderDocument } from "./resume-builder-document";

// OCR can take several minutes. Reclaim only after a worker is very likely gone.
const UPLOAD_PROCESSING_LEASE_MS = 10 * 60 * 1000;

export type SaveResumeFoundationInput = {
  userId: string;
  originalName?: string | null;
  fileBytes?: Uint8Array | null;
  fileMime?: string | null;
  resumeText: string;
  legacyReport?: unknown;
  overallScore?: number | null;
  targetRole?: string | null;
  links?: unknown;
  githubScan?: unknown;
  linkedinScan?: unknown;
  requestId?: string | null;
  extractedDocument?: ExtractedResumeDocument | null;
  creationReason?: ResumeCreationReason;
  identitySourceDocument?: CanonicalResumeDocument | null;
};

export type SavedResumeFoundation = PublishedResumeVersion & {
  filePath: string | null;
  upload: ValidatedResumeUpload | null;
  parserResult?: ResumeParseEnvelope<CanonicalResumeDocument>;
};

export type CreatedResumeUploadSession = {
  session: ResumeUploadSession;
  upload: { signedUrl: string; token: string; requiredContentType: string };
};

export class ResumeServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "ResumeServiceError";
  }
}

function safeLog(event: string, fields: Record<string, string | number | boolean | null | undefined>): void {
  console.info(`[resume] ${event}`, fields);
}

function normalizeIdempotencyKey(value: string | null | undefined): string {
  const key = value?.trim() ?? "";
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw new ResumeServiceError("IDEMPOTENCY_KEY_REQUIRED", "Provide an Idempotency-Key containing 8 to 128 safe characters.", 400);
  }
  return key;
}

function mapUploadError(error: ResumeUploadError): ResumeServiceError {
  return new ResumeServiceError(error.code, error.message, error.code === "UPLOAD_TOO_LARGE" ? 413 : 400);
}

function finalObjectPath(userId: string, resumeId: string, versionId: string, fileId: string, extension: string): string {
  return `users/${userId}/resumes/${resumeId}/versions/${versionId}/source/${fileId}.${extension}`;
}

function expectedSessionExtension(session: ResumeUploadSession): "pdf" | "docx" {
  return session.expectedMime === "application/pdf" || session.expectedName.toLowerCase().endsWith(".pdf") ? "pdf" : "docx";
}

async function findCommittedVersion(userId: string, resumeId: string, versionId: string) {
  try {
    return await getResumeVersion(userId, versionId);
  } catch {
    safeLog("publish_verification_failed", { resumeId, versionId });
    throw new ResumeServiceError("DEPENDENCY_UNAVAILABLE", "The resume publish result could not be verified. Retry shortly.", 503, true);
  }
}

async function parseFoundationResume(input: SaveResumeFoundationInput, documentId: string, executionId: string, upload: ValidatedResumeUpload | null): Promise<ResumeParseEnvelope<CanonicalResumeDocument>> {
  const options = { documentId, executionId, originalName: upload?.originalName ?? input.originalName, source: "upload" as const };
  let parsed: ResumeParseEnvelope<CanonicalResumeDocument>;
  if (input.extractedDocument) {
    if (upload && input.extractedDocument.dir.fileHash !== upload.sha256) {
      throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The extracted document does not match the validated upload.");
    }
    parsed = normalizeResumeDocument(input.extractedDocument, options);
  } else if (input.fileBytes && upload) {
    parsed = await parseResumeFile(input.fileBytes, upload.kind, options);
  } else {
    parsed = parseResumeTextDocument(input.resumeText, options);
  }
  if (parsed.validation.status === "failed") {
    const detail = parsed.validation.issues.find((issue) => issue.severity === "error")?.message ?? "The resume could not be normalized safely.";
    throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", detail);
  }
  if (input.identitySourceDocument) {
    const errors = validateBuilderDocument(input.identitySourceDocument);
    if (errors.length) throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", errors[0]);
    parsed.document = reconcileBuilderDocument(input.identitySourceDocument, parsed.document);
  }
  return parsed;
}

function parserValidationSummary(parsed: ResumeParseEnvelope<CanonicalResumeDocument>, sourceFileValidated: boolean) {
  return {
    status: parsed.validation.status,
    schemaValid: parsed.validation.schemaValid,
    parser: parsed.pipelineManifest.parser,
    confidence: parsed.confidence,
    issues: parsed.validation.issues,
    parseResultId: parsed.parseResultId,
    routeSummary: parsed.routeSummary,
    sourceFileValidated,
  };
}

export async function saveResumeFoundation(input: SaveResumeFoundationInput): Promise<SavedResumeFoundation> {
  const lineage = await getOrCreateBaseResumeLineage(input.userId, input.userId);
  const versionId = randomUUID();
  const fileId = input.fileBytes ? randomUUID() : null;
  let upload: ValidatedResumeUpload | null = null;
  let filePath: string | null = null;
  let documentHash: string | null = null;
  let contentHash: string | null = null;

  try {
    if (input.fileBytes) {
      upload = validateResumeUpload(
        { originalName: input.originalName || "resume.pdf", declaredMime: input.fileMime },
        input.fileBytes,
      );
    }
    const parsed = await parseFoundationResume(input, lineage.id, versionId, upload);
    if (input.fileBytes && upload) {
      filePath = finalObjectPath(input.userId, lineage.id, versionId, fileId!, upload.extension);
      if (!(await storeResumeFileAtPath(filePath, input.fileBytes, upload.detectedMime))) {
        throw new ResumeServiceError("DEPENDENCY_UNAVAILABLE", "The resume file could not be stored.", 503, true);
      }
    }
    const hashes = hashCanonicalResume(parsed.document);
    parsed.documentHash = hashes.documentHash;
    parsed.contentHash = hashes.contentHash;
    documentHash = hashes.documentHash;
    contentHash = hashes.contentHash;
    const published = await publishBaseResumeVersion({
      userId: input.userId,
      actorId: input.userId,
      resumeId: lineage.id,
      versionId,
      fileId,
      filePath,
      upload,
      document: parsed.document,
      documentText: parsed.documentText,
      documentHash: hashes.documentHash,
      contentHash: hashes.contentHash,
      creationReason: input.creationReason ?? (lineage.currentVersionId ? "resume_update" : "initial_upload"),
      validationSummary: parserValidationSummary(parsed, Boolean(upload)),
      legacyReport: input.legacyReport ?? {},
      overallScore: input.overallScore ?? null,
      targetRole: input.targetRole ?? null,
      links: input.links ?? extractResumeProfileLinks(parsed.documentText),
      githubScan: input.githubScan ?? null,
      linkedinScan: input.linkedinScan ?? null,
      requestId: input.requestId ?? null,
    });
    await saveResumeParseResult({
      userId: input.userId,
      resumeId: lineage.id,
      resumeVersionId: published.versionId,
      sourceFileId: published.fileId,
      result: parsed,
    }).catch((error) => safeLog("parse_result_persist_failed", { resumeId: lineage.id, versionId, retryable: error instanceof ResumeRepositoryError }));
    safeLog("version_published", { resumeId: lineage.id, versionId, versionNumber: published.versionNumber, hasFile: Boolean(fileId) });
    return { ...published, filePath, upload, parserResult: parsed };
  } catch (error) {
    if (filePath && documentHash && contentHash) {
      const committed = await findCommittedVersion(input.userId, lineage.id, versionId);
      if (committed) {
        return {
          resumeId: committed.resumeId,
          versionId: committed.id,
          versionNumber: committed.versionNumber,
          fileId: committed.sourceFileId,
          uploadedAt: committed.readyAt ?? committed.createdAt,
          timelineEventId: "",
          documentHash: committed.documentHash,
          contentHash: committed.contentHash,
          filePath,
          upload,
        };
      }
    }
    if (filePath) await removeResumeFiles([filePath]);
    if (!lineage.currentVersionId) await removeEmptyResumeLineage(input.userId, lineage.id).catch(() => undefined);
    if (error instanceof ResumeUploadError) throw mapUploadError(error);
    throw error;
  }
}

export async function createResumeUploadSession(input: {
  userId: string;
  originalName: string;
  declaredMime: string;
  byteSize: number;
  expectedHash?: string | null;
  intent: "create_base" | "update_base";
}): Promise<CreatedResumeUploadSession> {
  let declaration;
  try {
    declaration = validateResumeUploadDeclaration(input);
  } catch (error) {
    if (error instanceof ResumeUploadError) throw mapUploadError(error);
    throw error;
  }
  const lineage = await getOrCreateBaseResumeLineage(input.userId, input.userId);
  if (input.intent === "create_base" && lineage.currentVersionId) {
    throw new ResumeServiceError("RESUME_VERSION_CONFLICT", "A Base Resume already exists. Use update_base.", 409);
  }
  if (input.intent === "update_base" && !lineage.currentVersionId) {
    throw new ResumeServiceError("RESUME_NOT_FOUND", "Create the Base Resume before updating it.", 409);
  }

  const sessionId = randomUUID();
  const fileId = randomUUID();
  const versionId = randomUUID();
  const objectPath = `quarantine/${sessionId}/${fileId}.upload`;
  const createdAt = Date.now();
  const expiresAt = new Date(createdAt + 15 * 60 * 1000).toISOString();
  const signedUploadExpiresAt = new Date(
    createdAt + RESUME_SIGNED_UPLOAD_PROTECTION_MS,
  ).toISOString();
  const session = await createResumeUploadSessionRow({
    id: sessionId,
    userId: input.userId,
    resumeId: lineage.id,
    fileId,
    versionId,
    intent: input.intent,
    expectedName: declaration.originalName,
    safeName: declaration.safeName,
    expectedMime: declaration.declaredMime || (declaration.kind === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    expectedBytes: declaration.byteSize,
    expectedHash: declaration.expectedHash,
    objectPath,
    expiresAt,
    signedUploadExpiresAt,
  });
  const target = await createResumeSignedUploadTarget(objectPath);
  if (!target) {
    await failResumeUploadSession(input.userId, sessionId, "rejected", "DEPENDENCY_UNAVAILABLE", "Private storage is unavailable.");
    throw new ResumeServiceError("DEPENDENCY_UNAVAILABLE", "A private upload target could not be created.", 503, true);
  }
  safeLog("upload_session_created", { resumeId: lineage.id, sessionId, byteSize: declaration.byteSize, intent: input.intent });
  return { session, upload: { ...target, requiredContentType: session.expectedMime } };
}

export async function completeResumeUploadSession(input: {
  userId: string;
  sessionId: string;
  idempotencyKey: string | null | undefined;
  requestId?: string | null;
}): Promise<SavedResumeFoundation> {
  const key = normalizeIdempotencyKey(input.idempotencyKey);
  const session = await getResumeUploadSession(input.userId, input.sessionId);
  if (!session) throw new ResumeServiceError("RESUME_NOT_FOUND", "The upload session was not found.", 404);
  if (session.status === "completed") {
    const version = await getResumeVersion(input.userId, session.versionId);
    if (!version) throw new ResumeServiceError("DEPENDENCY_UNAVAILABLE", "The completed resume version could not be loaded.", 503, true);
    return {
      resumeId: version.resumeId,
      versionId: version.id,
      versionNumber: version.versionNumber,
      fileId: version.sourceFileId,
      uploadedAt: version.readyAt ?? version.createdAt,
      timelineEventId: "",
      documentHash: version.documentHash,
      contentHash: version.contentHash,
      filePath: null,
      upload: null,
    };
  }
  if (session.status === "rejected" || session.status === "expired") {
    throw new ResumeServiceError(session.errorCode || "UPLOAD_EXPIRED", session.errorSummary || "This upload session cannot be completed.", 409);
  }
  if (session.status !== "processing" && Date.parse(session.expiresAt) <= Date.now()) {
    await failResumeUploadSession(input.userId, session.id, "expired", "UPLOAD_EXPIRED", "The upload session expired.");
    await removeResumeFiles([session.objectPath]);
    throw new ResumeServiceError("UPLOAD_EXPIRED", "The upload session expired. Start a new upload.", 410);
  }
  if (session.completionIdempotencyKey && session.completionIdempotencyKey !== key) {
    throw new ResumeServiceError("RESUME_VERSION_CONFLICT", "This upload is already being completed by another request.", 409, true);
  }
  let claimed = false;
  if (session.status === "processing") {
    const staleBefore = new Date(Date.now() - UPLOAD_PROCESSING_LEASE_MS).toISOString();
    if (Date.parse(session.updatedAt) >= Date.parse(staleBefore)) {
      throw new ResumeServiceError("RESUME_VERSION_CONFLICT", "This upload is already being processed.", 409, true);
    }
    claimed = await reclaimResumeUploadSession(input.userId, session.id, key, staleBefore);
  } else {
    claimed = await claimResumeUploadSession(input.userId, session.id, key);
  }
  if (!claimed) {
    throw new ResumeServiceError("RESUME_VERSION_CONFLICT", "This upload is already being processed.", 409, true);
  }

  let finalPath: string | null = null;
  let validatedUpload: ValidatedResumeUpload | null = null;
  try {
    const recoveryPath = finalObjectPath(
      input.userId,
      session.resumeId,
      session.versionId,
      session.fileId,
      expectedSessionExtension(session),
    );
    let sourceAtFinalPath = false;
    let bytes = await downloadResumeFile(session.objectPath);
    if (!bytes && session.status === "processing") {
      bytes = await downloadResumeFile(recoveryPath);
      sourceAtFinalPath = Boolean(bytes);
      if (sourceAtFinalPath) finalPath = recoveryPath;
    }
    if (!bytes) throw new ResumeServiceError("UPLOAD_SECURITY_REJECTED", "The uploaded object could not be verified.", 400);
    if (bytes.length !== session.expectedBytes) {
      throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The uploaded byte size does not match the upload session.");
    }
    const upload = validateResumeUpload(
      { originalName: session.expectedName, declaredMime: session.expectedMime, expectedHash: session.expectedHash },
      bytes,
    );
    validatedUpload = upload;
    const parsed = await parseFoundationResume({
      userId: input.userId,
      originalName: upload.originalName,
      fileBytes: bytes,
      fileMime: upload.detectedMime,
      resumeText: "",
    }, session.resumeId, session.versionId, upload);
    const hashes = hashCanonicalResume(parsed.document);
    parsed.documentHash = hashes.documentHash;
    parsed.contentHash = hashes.contentHash;
    finalPath = finalObjectPath(input.userId, session.resumeId, session.versionId, session.fileId, upload.extension);
    if (sourceAtFinalPath && finalPath !== recoveryPath) {
      throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The promoted resume file type does not match the upload session.");
    }
    if (!sourceAtFinalPath && !(await moveResumeFile(session.objectPath, finalPath))) {
      throw new ResumeServiceError("DEPENDENCY_UNAVAILABLE", "The verified resume could not be promoted from quarantine.", 503, true);
    }
    const published = await publishBaseResumeVersion({
      userId: input.userId,
      actorId: input.userId,
      resumeId: session.resumeId,
      versionId: session.versionId,
      fileId: session.fileId,
      filePath: finalPath,
      upload,
      document: parsed.document,
      documentText: parsed.documentText,
      documentHash: hashes.documentHash,
      contentHash: hashes.contentHash,
      creationReason: session.intent === "create_base" ? "initial_upload" : "resume_update",
      validationSummary: parserValidationSummary(parsed, true),
      legacyReport: {},
      overallScore: null,
      targetRole: null,
      links: extractResumeProfileLinks(parsed.documentText),
      githubScan: null,
      linkedinScan: null,
      uploadSessionId: session.id,
      requestId: input.requestId ?? null,
    });
    await saveResumeParseResult({
      userId: input.userId,
      resumeId: session.resumeId,
      resumeVersionId: published.versionId,
      sourceFileId: published.fileId,
      result: parsed,
    }).catch((error) => safeLog("parse_result_persist_failed", { resumeId: session.resumeId, versionId: session.versionId, retryable: error instanceof ResumeRepositoryError }));
    safeLog("upload_completed", { resumeId: session.resumeId, sessionId: session.id, versionNumber: published.versionNumber });
    return { ...published, filePath: finalPath, upload, parserResult: parsed };
  } catch (error) {
    if (finalPath) {
      const committed = await findCommittedVersion(input.userId, session.resumeId, session.versionId);
      if (committed) {
        return {
          resumeId: committed.resumeId,
          versionId: committed.id,
          versionNumber: committed.versionNumber,
          fileId: committed.sourceFileId,
          uploadedAt: committed.readyAt ?? committed.createdAt,
          timelineEventId: "",
          documentHash: committed.documentHash,
          contentHash: committed.contentHash,
          filePath: finalPath,
          upload: validatedUpload,
        };
      }
    }
    await removeResumeFiles(finalPath ? [finalPath] : [session.objectPath]);
    const mapped = error instanceof ResumeUploadError ? mapUploadError(error) : error;
    const code = mapped instanceof ResumeServiceError ? mapped.code : mapped instanceof ResumeRepositoryError ? mapped.code : "DEPENDENCY_UNAVAILABLE";
    const message = mapped instanceof Error ? mapped.message : "The upload could not be completed.";
    await failResumeUploadSession(input.userId, session.id, "rejected", code, message).catch(() => undefined);
    throw mapped;
  }
}

export async function getBaseResumeWithLegacyFallback(userId: string): Promise<ResumeResource | null> {
  try {
    return await getBaseResumeResource(userId);
  } catch (error) {
    if (!(error instanceof ResumeFoundationUnavailableError)) throw error;
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("base_resumes")
    .select("id, version, original_name, file_mime, file_size, resume_text, parsed_data, uploaded_at, created_at, updated_at")
    .eq("user_id", userId)
    .eq("is_current", true)
    .maybeSingle();
  if (error || !data) return null;
  const built = buildCanonicalResumeDocument(String(data.resume_text ?? ""), {
    documentId: String(data.id),
    originalName: data.original_name ? String(data.original_name) : null,
    importedAt: String(data.uploaded_at),
    source: "migration",
  });
  const hashes = hashCanonicalResume(built.document);
  const currentVersion: ResumeVersionSummary = {
    id: String(data.id),
    resumeId: String(data.id),
    versionNumber: Number(data.version),
    status: "ready",
    documentSchemaVersion: built.document.schemaVersion,
    documentHash: hashes.documentHash,
    contentHash: hashes.contentHash,
    sourceFileId: null,
    parentVersionId: null,
    restoredFromVersionId: null,
    creationReason: "migration",
    parser: { name: "talentlaunch-legacy", version: "1" },
    normalizerVersion: "1.0",
    validationSummary: { status: "legacy" },
    createdAt: String(data.created_at),
    readyAt: String(data.uploaded_at),
    sourceFile: data.file_mime
      ? {
          id: String(data.id),
          originalName: data.original_name ? String(data.original_name) : null,
          detectedMime: String(data.file_mime),
          byteSize: data.file_size == null ? null : Number(data.file_size),
          securityStatus: "legacy",
          createdAt: String(data.created_at),
        }
      : null,
  };
  return {
    id: String(data.id),
    userId,
    kind: "base",
    title: "Base Resume",
    status: "active",
    currentVersionId: String(data.id),
    createdAt: String(data.created_at),
    updatedAt: String(data.updated_at),
    currentVersion,
  };
}

export function publicUploadSession(session: ResumeUploadSession) {
  return {
    id: session.id,
    intent: session.intent,
    status: session.status,
    expectedName: session.expectedName,
    expectedMime: session.expectedMime,
    expectedBytes: session.expectedBytes,
    expiresAt: session.expiresAt,
    completedAt: session.completedAt,
    error: session.errorCode ? { code: session.errorCode, detail: session.errorSummary } : null,
    resumeId: session.resumeId,
    resumeVersionId: session.status === "completed" ? session.versionId : null,
  };
}
