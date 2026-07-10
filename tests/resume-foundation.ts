import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { extractResumeBytes } from "../src/lib/extract";
import {
  buildCanonicalResumeDocument,
  hashCanonicalResume,
  validateCanonicalResumeDocument,
} from "../src/lib/resume-foundation";
import { decodeTimelineCursor, encodeTimelineCursor } from "../src/lib/resume-repository";
import {
  ResumeUploadError,
  validateResumeUpload,
  validateResumeUploadDeclaration,
} from "../src/lib/resume-upload-security";

const RESUME = `Yash Varpe
yash@example.com | +91 9876543210 | linkedin.com/in/yash | github.com/yash

Summary
Software engineer building reliable web products.

Experience
Developer Intern | Example Labs | Jan 2025 - Present
- Built a TypeScript dashboard used by 500 students.
- Reduced report latency by 35% through query optimization.

Skills
TypeScript, React, PostgreSQL

Education
B.Tech Computer Science | 2022 - 2026`;

async function validDocx(extra?: (zip: JSZip) => void): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  zip.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>');
  extra?.(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

async function main() {
  const first = buildCanonicalResumeDocument(RESUME, {
    documentId: "00000000-0000-4000-8000-000000000001",
    originalName: "Yash Resume.pdf",
    importedAt: "2026-07-10T00:00:00.000Z",
  });
  const second = buildCanonicalResumeDocument(RESUME.replace(/\n/g, "\r\n"), {
    documentId: "00000000-0000-4000-8000-000000000001",
    originalName: "Yash Resume.pdf",
    importedAt: "2026-07-10T00:00:00.000Z",
  });
  assert.equal(validateCanonicalResumeDocument(first.document), true);
  assert.deepEqual(first.document, second.document, "line-ending normalization is deterministic");
  assert.equal(first.document.basics.name, "Yash Varpe");
  assert.equal(first.document.basics.github, "github.com/yash");
  assert.ok(first.document.sections.some((section) => section.type === "experience"));
  assert.ok(first.document.sections.flatMap((section) => section.items).some((item) => item.kind === "bullet"));

  const firstHashes = hashCanonicalResume(first.document);
  const secondHashes = hashCanonicalResume(second.document);
  assert.deepEqual(firstHashes, secondHashes, "same canonical document has stable hashes");
  const renamed = buildCanonicalResumeDocument(RESUME, {
    documentId: "00000000-0000-4000-8000-000000000001",
    originalName: "Renamed Resume.pdf",
    importedAt: "2026-07-11T00:00:00.000Z",
  });
  const renamedHashes = hashCanonicalResume(renamed.document);
  assert.equal(firstHashes.contentHash, renamedHashes.contentHash, "content hash ignores import metadata");
  assert.notEqual(firstHashes.documentHash, renamedHashes.documentHash, "document hash includes provenance metadata");
  const reidentified = buildCanonicalResumeDocument(RESUME, {
    documentId: "00000000-0000-4000-8000-000000000099",
    originalName: "Yash Resume.pdf",
    importedAt: "2026-07-12T00:00:00.000Z",
  });
  const reidentifiedHashes = hashCanonicalResume(reidentified.document);
  assert.equal(firstHashes.contentHash, reidentifiedHashes.contentHash, "content hash ignores document identity and evidence IDs");
  assert.notEqual(firstHashes.documentHash, reidentifiedHashes.documentHash, "document hash keeps version identity and provenance");

  assert.throws(
    () => validateResumeUploadDeclaration({ originalName: "resume.exe", declaredMime: "application/pdf", byteSize: 100 }),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_FORMAT_UNSUPPORTED",
  );
  assert.throws(
    () => validateResumeUploadDeclaration({ originalName: "resume.pdf", declaredMime: "application/pdf", byteSize: 5 * 1024 * 1024 + 1 }),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_TOO_LARGE",
  );

  const pdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
  const validPdf = validateResumeUpload({ originalName: "resume.pdf", declaredMime: "application/pdf" }, pdf);
  assert.equal(validPdf.kind, "pdf");
  assert.match(validPdf.sha256, /^[0-9a-f]{64}$/);
  assert.throws(
    () => validateResumeUpload({ originalName: "resume.docx", declaredMime: "application/pdf" }, pdf),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_FORMAT_UNSUPPORTED",
  );
  const encryptedPdf = new TextEncoder().encode("%PDF-1.7\n/Encrypt 1 0 R\n%%EOF\n");
  assert.throws(
    () => validateResumeUpload({ originalName: "resume.pdf", declaredMime: "application/pdf" }, encryptedPdf),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_SECURITY_REJECTED",
  );
  const activePdf = new TextEncoder().encode("%PDF-1.7\n/JavaScript (alert)\n%%EOF\n");
  assert.throws(
    () => validateResumeUpload({ originalName: "resume.pdf", declaredMime: "application/pdf" }, activePdf),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_SECURITY_REJECTED",
  );
  await assert.rejects(
    () => extractResumeBytes(activePdf),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_SECURITY_REJECTED",
    "legacy resume extraction uses the same active-content validation",
  );

  const docx = await validDocx();
  const validWord = validateResumeUpload({
    originalName: "resume.docx",
    declaredMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }, docx);
  assert.equal(validWord.kind, "docx");
  const macroDocx = await validDocx((zip) => zip.file("word/vbaProject.bin", new Uint8Array([1, 2, 3])));
  assert.throws(
    () => validateResumeUpload({ originalName: "resume.docx", declaredMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, macroDocx),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_SECURITY_REJECTED",
  );
  await assert.rejects(
    () => extractResumeBytes(macroDocx),
    (error) => error instanceof ResumeUploadError && error.code === "UPLOAD_SECURITY_REJECTED",
    "legacy resume extraction rejects macro-enabled archives",
  );

  const cursor = encodeTimelineCursor({ occurredAt: "2026-07-10T00:00:00.000Z", id: "00000000-0000-4000-8000-000000000001" });
  assert.deepEqual(decodeTimelineCursor(cursor), { occurredAt: "2026-07-10T00:00:00.000Z", id: "00000000-0000-4000-8000-000000000001" });
  assert.equal(decodeTimelineCursor("not-a-cursor"), null);

  const migration = readFileSync("supabase/migrations/20260710070847_resume_foundation.sql", "utf8");
  for (const table of ["resume_versions", "resume_files", "resume_upload_sessions", "career_timeline_events", "domain_event_outbox", "resume_audit_log"]) {
    assert.ok(migration.includes(`public.${table}`), `${table} exists in the migration`);
    assert.ok(migration.includes(`alter table public.${table} enable row level security`), `${table} has RLS`);
    assert.ok(migration.includes(`revoke all on table public.${table} from anon, authenticated`), `${table} revokes browser roles`);
  }
  assert.ok(migration.includes("resume_versions_immutable_ready"), "ready version immutability is enforced");
  assert.ok(migration.includes("pg_advisory_xact_lock"), "version allocation is serialized");
  assert.ok(migration.includes("publish_base_resume_version"), "atomic publish function exists");
  assert.ok(migration.includes("tombstone_resume_version"), "safe immutable-version removal function exists");
  assert.ok(migration.includes("resume.version.activated"), "activation event is written to the outbox");
  assert.ok(migration.includes("insert into public.base_resumes"), "legacy compatibility write remains");

  const uploadRoute = readFileSync("src/app/api/v1/resume-uploads/route.ts", "utf8");
  const versionRoute = readFileSync("src/app/api/v1/resume-versions/[versionId]/route.ts", "utf8");
  const downloadRoute = readFileSync("src/app/api/v1/resume-files/[fileId]/download/route.ts", "utf8");
  assert.ok(uploadRoute.includes("getAuthUserId()") && uploadRoute.includes("ensureAppUser()"), "upload API authenticates and provisions the server-side user");
  assert.ok(versionRoute.includes("getResumeVersion(userId, versionId)"), "version API scopes reads to the authenticated user");
  assert.ok(downloadRoute.includes("getOwnedResumeFile(userId, fileId)"), "download API verifies file ownership");
  assert.ok(downloadRoute.includes("300"), "source download links are short lived");

  console.log("resume foundation tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
