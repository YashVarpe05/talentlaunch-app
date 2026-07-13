import assert from "node:assert/strict";
import { RESUME_TEMPLATES, getResumeTemplate, normalizeBuilderSettings } from "../src/lib/resume-templates";
import type { ResumeExportFormat, ResumeExportVerification, ResumeExportVerificationBundle } from "../src/lib/resume-export-verification";
import { applyResumeVariantPatch, buildPresentationPatch, buildResumeVariantPatch, buildResumeVariantReadinessReport, compareResumeVariant, isResumeVariantExportCertified, previewResumeVariantRebase, readResumeVariantFreshness, readResumeVariantMetrics, rebaseResumeVariant, resumeVariantExportFilename, resumeVariantFreshnessMessages } from "../src/lib/resume-variants";

const base = `# Yash Varpe

yash@example.com

## Summary

Full stack developer.

## Skills

React, Node.js

## Projects

- Built an application.
`;

const tailored = `# Yash Varpe

yash@example.com | github.com/yash

## Summary

Full stack developer focused on reliable APIs.

## Projects

- Built an application with tested REST APIs.

## Skills

React, Node.js, SQL
`;

const patch = buildResumeVariantPatch(base, tailored);
assert.ok(patch.header, "changed header is sparse");
assert.ok(patch.sections?.["summary:1"]);
assert.ok(patch.sectionOrder, "reordering is represented separately");
assert.equal(applyResumeVariantPatch(base, patch), tailored);
const comparison = compareResumeVariant(base, patch);
assert.equal(comparison.changedHeader, true);
assert.deepEqual(comparison.changedSections.sort(), ["Projects", "Skills", "Summary"]);
assert.equal(comparison.reordered, true);
assert.equal(JSON.stringify(patch).includes("Full stack developer.\n\n## Skills"), false, "patch does not store the full base document");

assert.equal(RESUME_TEMPLATES.length, 10, "all supported builder themes are registered");
assert.deepEqual(
  new Set(RESUME_TEMPLATES.map((template) => template.label)),
  new Set(["Professional", "Modern", "Minimal", "Executive Polished", "Startup", "Classic", "Engineering", "Student", "Academic", "Designer"]),
);
const engineering = normalizeBuilderSettings({ templateId: "engineering", accentColor: "#123456" });
assert.equal(engineering.templateId, "engineering");
assert.equal(engineering.accentColor, "#123456");
assert.equal(getResumeTemplate("unknown").templateId, "ats-clean");
const presentationPatch = buildPresentationPatch(engineering, normalizeBuilderSettings({ templateId: "ats-clean" }));
assert.equal(presentationPatch.templateId, "engineering");
assert.equal(JSON.stringify(presentationPatch).includes("Full stack developer"), false, "presentation patch contains no resume content");

function artifact(format: ResumeExportFormat, certified: boolean): ResumeExportVerification {
  return {
    format,
    verifiedAt: "2026-07-13T00:00:00.000Z",
    templateId: "ats-clean",
    score: 88,
    scoreStatus: "final",
    confidence: 0.91,
    targetReached: false,
    parseVerified: certified,
    certified,
    selectableText: true,
    textRetention: certified ? 100 : 82,
    sections: { retained: 4, total: 4, missing: [] },
    contacts: { retained: 3, total: 3, missing: [] },
    links: { retained: 2, total: 2, missing: [] },
    layout: { pageFit: "one_page", orphanHeadings: [], clipped: !certified },
    pages: format === "pdf" ? 1 : null,
    warnings: certified ? [] : ["Export content was clipped."],
  };
}

function verification(pdfCertified: boolean, docxCertified: boolean): ResumeExportVerificationBundle {
  return {
    verifiedAt: "2026-07-13T00:00:00.000Z",
    templateId: "ats-clean",
    draft: { score: 88, scoreStatus: "final", confidence: 0.91 },
    pdf: artifact("pdf", pdfCertified),
    docx: artifact("docx", docxCertified),
    verified90Plus: false,
  };
}

const readyReport = buildResumeVariantReadinessReport({
  source: "application",
  targetRole: "Frontend Developer",
  company: "Example Labs",
  applicationId: "11111111-1111-4111-8111-111111111111",
  sourceContext: { baseVersionId: "22222222-2222-4222-8222-222222222222", jobFingerprint: "a".repeat(64) },
  resumeQuality: { score: 88, status: "final", confidence: 0.91 },
  jobMatch: null,
  exportVerification: verification(true, true),
  generatedAt: "2026-07-13T00:00:00.000Z",
});
assert.equal(readyReport.readiness.status, "ready", "machine-readable PDF and DOCX exports make the variant export-ready");
assert.match(readyReport.readiness.warnings.join(" "), /90\+ quality target is not yet verified/);
assert.deepEqual(readResumeVariantMetrics(readyReport), { resumeQualityScore: 88, jobFitScore: null, exportCertified: true, verified90Plus: false });
assert.equal(isResumeVariantExportCertified(readyReport), true);
assert.equal(resumeVariantExportFilename("Yash Varpe - Frontend Resume", "pdf"), "Yash_Varpe_-_Frontend_Resume.pdf");
assert.equal(resumeVariantExportFilename("***", "docx"), "resume.docx");

const currentFreshness = readResumeVariantFreshness({ report: readyReport, baseVersionId: readyReport.sourceContext!.baseVersionId, currentBaseVersionId: readyReport.sourceContext!.baseVersionId, applicationId: readyReport.applicationId, currentJobFingerprint: "a".repeat(64) });
assert.deepEqual(currentFreshness, { status: "current", reasons: [] });
const baseChanged = readResumeVariantFreshness({ report: readyReport, baseVersionId: readyReport.sourceContext!.baseVersionId, currentBaseVersionId: "33333333-3333-4333-8333-333333333333", applicationId: readyReport.applicationId, currentJobFingerprint: "a".repeat(64) });
assert.deepEqual(baseChanged, { status: "stale", reasons: ["base_resume_changed"] });
const jobChanged = readResumeVariantFreshness({ report: readyReport, baseVersionId: readyReport.sourceContext!.baseVersionId, currentBaseVersionId: readyReport.sourceContext!.baseVersionId, applicationId: readyReport.applicationId, currentJobFingerprint: "b".repeat(64) });
assert.deepEqual(jobChanged, { status: "stale", reasons: ["job_description_changed"] });
const legacyFreshness = readResumeVariantFreshness({ report: { ...readyReport, sourceContext: undefined }, baseVersionId: readyReport.sourceContext!.baseVersionId, currentBaseVersionId: readyReport.sourceContext!.baseVersionId, applicationId: readyReport.applicationId, currentJobFingerprint: "a".repeat(64) });
assert.deepEqual(legacyFreshness, { status: "unknown", reasons: ["verification_context_missing"] });
assert.match(resumeVariantFreshnessMessages(legacyFreshness)[0], /fresh verification/);

const newerBase = base.replace("React, Node.js", "React, Node.js, TypeScript");
const summaryVariant = base.replace("Full stack developer.", "Full stack developer focused on reliable APIs.");
const cleanRebase = rebaseResumeVariant({ oldBaseMarkdown: base, currentBaseMarkdown: newerBase, patch: buildResumeVariantPatch(base, summaryVariant) });
assert.deepEqual(cleanRebase.preview.conflicts, [], "non-overlapping Base and variant changes merge automatically");
assert.match(cleanRebase.markdown ?? "", /reliable APIs/);
assert.match(cleanRebase.markdown ?? "", /TypeScript/);

const competingBase = base.replace("Full stack developer.", "Frontend developer building accessible products.");
const competingVariant = base.replace("Full stack developer.", "Frontend developer focused on design systems.");
const competingPatch = buildResumeVariantPatch(base, competingVariant);
const conflictPreview = previewResumeVariantRebase(base, competingBase, competingPatch);
assert.deepEqual(conflictPreview.conflicts.map((conflict) => conflict.key), ["summary:1"]);
const unresolvedRebase = rebaseResumeVariant({ oldBaseMarkdown: base, currentBaseMarkdown: competingBase, patch: competingPatch });
assert.equal(unresolvedRebase.markdown, null, "competing changes cannot be silently rebased");
assert.deepEqual(unresolvedRebase.unresolved, ["summary:1"]);
const keepCurrent = rebaseResumeVariant({ oldBaseMarkdown: base, currentBaseMarkdown: competingBase, patch: competingPatch, resolutions: { "summary:1": "current" } });
assert.match(keepCurrent.markdown ?? "", /accessible products/);
assert.doesNotMatch(keepCurrent.markdown ?? "", /design systems/);
const keepVariant = rebaseResumeVariant({ oldBaseMarkdown: base, currentBaseMarkdown: competingBase, patch: competingPatch, resolutions: { "summary:1": "variant" } });
assert.match(keepVariant.markdown ?? "", /design systems/);

const reviewReport = buildResumeVariantReadinessReport({ ...readyReport, source: "practice", exportVerification: verification(true, false) });
assert.equal(reviewReport.readiness.status, "needs_review", "a failed DOCX certification cannot be labelled ready");
assert.equal(isResumeVariantExportCertified(reviewReport), false);
assert.match(reviewReport.readiness.blockers.join(" "), /DOCX export/);
assert.deepEqual(readResumeVariantMetrics({ score: 73 }), { resumeQualityScore: null, jobFitScore: 73, exportCertified: false, verified90Plus: false }, "legacy raw job-match reports remain readable");

console.log("resume variant tests passed");
