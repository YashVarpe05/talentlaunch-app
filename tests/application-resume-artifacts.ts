import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeApplicationResumeArtifact,
  resumeArtifactEventKey,
  resumeArtifactEventSummary,
  type ApplicationResumeArtifactSnapshot,
} from "../src/lib/application-resume-artifacts";

const artifact: ApplicationResumeArtifactSnapshot = {
  schemaVersion: "1.0",
  applicationId: "00000000-0000-4000-8000-000000000001",
  variantId: "00000000-0000-4000-8000-000000000002",
  baseVersionId: "00000000-0000-4000-8000-000000000003",
  baseVersionNumber: 4,
  variantUpdatedAt: "2026-07-13T12:00:00.000Z",
  format: "pdf",
  filename: "Platform_Engineer.pdf",
  sha256: "a".repeat(64),
  byteSize: 48_000,
  templateId: "professional",
  resumeQualityScore: 92,
  jobFitScore: 84,
  verified90Plus: true,
  certifiedAt: "2026-07-13T11:59:00.000Z",
  exportedAt: "2026-07-13T12:01:00.000Z",
};

assert.deepEqual(normalizeApplicationResumeArtifact(artifact), artifact);
assert.equal(normalizeApplicationResumeArtifact({ ...artifact, sha256: "not-a-hash" }), null);
assert.equal(normalizeApplicationResumeArtifact({ ...artifact, filename: "Platform_Engineer.docx" }), null);
assert.equal(normalizeApplicationResumeArtifact({ ...artifact, byteSize: 30 * 1024 * 1024 }), null);
assert.equal(normalizeApplicationResumeArtifact({ ...artifact, applicationId: "another-user-value" }), null);

const exportKey = resumeArtifactEventKey("exported", artifact);
assert.equal(exportKey, resumeArtifactEventKey("exported", { ...artifact }));
assert.notEqual(exportKey, resumeArtifactEventKey("exported", { ...artifact, format: "docx", filename: "Platform_Engineer.docx" }));
assert.equal(resumeArtifactEventKey("submitted", artifact, "00000000-0000-4000-8000-000000000004"), "resume_submitted:00000000-0000-4000-8000-000000000004");
assert.match(resumeArtifactEventSummary(artifact), /^PDF \| Platform_Engineer\.pdf \| SHA-256 a{12}$/);

const root = process.cwd();
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20260713180139_application_resume_artifact_events.sql"), "utf8");
assert.match(migration, /resume_exported/);
assert.match(migration, /resume_submitted/);

const applicationService = fs.readFileSync(path.join(root, "src/lib/applications.ts"), "utf8");
assert.match(applicationService, /error\?\.code === "23505"/);
assert.match(applicationService, /eq\("idempotency_key", input\.idempotencyKey\)/);
assert.match(applicationService, /confirmation: "user"/);

console.log("application Resume artifact tests passed");
