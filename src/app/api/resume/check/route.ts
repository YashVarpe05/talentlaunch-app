import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { extractResumeDocument } from "@/lib/resume-document-extractors";
import type { ExtractedResumeDocument } from "@/lib/resume-parser-types";
import { normalizeResumeDocument, parseResumeTextDocument } from "@/lib/resume-parser";
import { runResumeIntelligence } from "@/lib/resume-intelligence";
import { saveResumeIntelligenceAnalysis } from "@/lib/resume-intelligence-repository";
import { applyResumeIntelligence } from "@/lib/resume-intelligence-legacy";
import { buildElicitationQuestion, findElicitationTargets } from "@/lib/evidence-elicitation";
import { AiBusyError, generateResumeRedFlags, matchResumeDeterministic } from "@/lib/ai";
import { saveBaseResume, updateBaseResumeAnalysisProjection } from "@/lib/base-resume";
import { buildGithubEnrichmentChecks, computeGithubJdMatchScore, scanGithubPublicProfile } from "@/lib/github-public-scan";
import { buildRuleReport, normalizeTargetRole, withExtraChecks, type CheckResult, type ResumeReport } from "@/lib/resume-checker";
import { buildJobMatchChecks, buildJobMatchIntelligence } from "@/lib/resume-job-intelligence";
import { saveCheckerReport, updateCheckerReportAnalysis } from "@/lib/resume-checker-history";
import { unsavedCheckerHistoryWarning } from "@/lib/resume-checker-persistence";
import { extractResumeProfileLinks } from "@/lib/resume-links";
import { buildResumeReportSnapshot } from "@/lib/resume-report-view-model";
import { getAuthUserId } from "@/lib/server-auth";
import { DEFAULT_BUILDER_SETTINGS } from "@/lib/resume-templates";
import { ResumeUploadError, validateResumeUpload } from "@/lib/resume-upload-security";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";
import { isResumeUuid } from "@/lib/resume-api";
import { resumeDocumentToMarkdown } from "@/lib/resume-foundation";
import { buildLinkedInReportChecks } from "@/lib/linkedin-intelligence";
import { getLinkedInIntelligenceProjection } from "@/lib/linkedin-repository";
import { getProfileSyncState } from "@/lib/profile-sync-service";
import { buildProfileSyncReportChecks } from "@/lib/profile-sync-report";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { triggerCareerAgentInBackground } from "@/lib/career-agent/runner";
import { after } from "next/server";

export const runtime = "nodejs";

// POST (multipart) { resume: File } OR { resumeText: string }
// The checked resume becomes the user's current Base Resume when persistence
// is configured. LinkedIn is URL reachability-only; GitHub is public read-only enrichment.
async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await ensureAppUser();

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_UPLOAD_BYTES + 512 * 1024) {
    return NextResponse.json({ error: "Resume request too large." }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a multipart resume request." }, { status: 400 });
  const file = form.get("resume");
  const resumeTextField = String(form.get("resumeText") ?? "").trim();
  const draftOnly = form.get("mode") === "draft";
  const reportIdValue = String(form.get("reportId") ?? "").trim();
  const existingReportId = isResumeUuid(reportIdValue) ? reportIdValue : "";
  const targetRole = normalizeTargetRole(String(form.get("targetRole") ?? ""));
  const jobDescription = String(form.get("jobDescription") ?? "").replace(/\s+/g, " ").trim().slice(0, 6000) || null;

  let resumeText: string;
  let fileMeta: { filename?: string; sizeBytes?: number; mime?: string } | undefined;
  let fileBytes: Uint8Array | null = null;
  let extractedDocument: ExtractedResumeDocument | null = null;

  if (resumeTextField) {
    if (resumeTextField.length > MAX_TEXT_CHARS) {
      return NextResponse.json({ error: "Resume text too large." }, { status: 413 });
    }
    resumeText = resumeTextField;
    const draftFilename = String(form.get("filename") ?? "")
      .replace(/[^\w .-]+/g, " ")
      .trim()
      .slice(0, 160);
    if (draftOnly && draftFilename) {
      fileMeta = {
        filename: draftFilename,
        mime: draftFilename.toLowerCase().endsWith(".pdf")
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
    }
  } else if (file instanceof File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 413 });
    }
    try {
      fileBytes = new Uint8Array(await file.arrayBuffer());
      const upload = validateResumeUpload(
        { originalName: file.name, declaredMime: file.type },
        fileBytes,
      );
      fileMeta = {
        filename: upload.originalName,
        sizeBytes: upload.byteSize,
        mime: upload.detectedMime,
      };
      extractedDocument = await extractResumeDocument(fileBytes, upload.kind);
      resumeText = extractedDocument.text;
    } catch (error) {
      const message = error instanceof ResumeUploadError
        ? error.message
        : "Couldn't read that file. Upload a text-based PDF or DOCX.";
      return NextResponse.json({ error: message }, { status: error instanceof ResumeUploadError && error.code === "UPLOAD_TOO_LARGE" ? 413 : 400 });
    }
  } else {
    return NextResponse.json({ error: "Attach your resume (PDF or DOCX)." }, { status: 400 });
  }

  if (resumeText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      { error: "Your resume looks empty or image-based - ATS can't read it. Upload a text PDF/DOCX." },
      { status: 400 },
    );
  }

  const parserResult = extractedDocument
    ? normalizeResumeDocument(extractedDocument, { originalName: fileMeta?.filename ?? null, source: "upload" })
    : parseResumeTextDocument(resumeText, { originalName: fileMeta?.filename ?? null, source: draftOnly ? "builder" : "upload" });
  if (parserResult.validation.status === "failed") {
    return NextResponse.json({ error: parserResult.validation.issues.find((issue) => issue.severity === "error")?.message ?? "The resume could not be normalized safely." }, { status: 422 });
  }

  const resumeDocument = parserResult.document;
  const ruleReport = buildRuleReport({ resumeText, document: resumeDocument, file: fileMeta, targetRole });
  const extra: CheckResult[] = [];
  const links = extractResumeProfileLinks(resumeText);
  const githubScanPromise = scanGithubPublicProfile({
    githubUrl: links.github?.url,
    username: links.github?.username,
    resumeText,
    document: resumeDocument,
  }).then((scan) => ({ scan, note: "" })).catch((error) => {
      apiLogError(req, "resume_check.github_scan_failed", error);
      return { scan: null, note: "GitHub public scan is temporarily unavailable. Your resume report still ran." };
    });
  const aiChecksPromise = (async (): Promise<{ checks: CheckResult[]; note: string }> => {
    const overLimit = await enforceDailyLimit(userId, user?.current_plan ?? "free", "resume_check");
    if (overLimit) {
      return { checks: [], note: "Daily AI limit reached - the checks above are your full report. AI analysis resets tomorrow." };
    }
    try {
      const checks = await withAiRequestContext(userId, () =>
        generateResumeRedFlags({ resumeText, document: resumeDocument, targetRole }),
      );
      return { checks, note: "" };
    } catch (error) {
      if (error instanceof AiBusyError) {
        return { checks: [], note: "AI credibility and interview-risk analysis is busy right now - the checks above are ready; try again in a minute." };
      }
      apiLogError(req, "resume_check.red_flags_failed", error);
      return { checks: [], note: "AI red-flag analysis is temporarily unavailable." };
    }
  })();
  const linkedinProjectionPromise = getLinkedInIntelligenceProjection(userId);

  let jobMatchNote = "";
  let jobMatch: ReturnType<typeof buildJobMatchIntelligence> | null = null;
  if (jobDescription) {
    try {
      const match = matchResumeDeterministic({ resumeText, jdText: jobDescription });
      jobMatch = buildJobMatchIntelligence({ document: resumeDocument, jobDescription, targetRole, match });
      extra.push(...buildJobMatchChecks(jobMatch));
    } catch (error) {
      apiLogError(req, "resume_check.job_match_failed", error);
      jobMatchNote = "Job-description matching is temporarily unavailable; the rest of the report is complete.";
    }
  }

  const [{ scan: githubScan, note: githubNote }, aiResult, linkedinProjection] = await Promise.all([githubScanPromise, aiChecksPromise, linkedinProjectionPromise]);
  extra.push(
    ...buildGithubEnrichmentChecks(resumeDocument, githubScan, jobDescription),
    ...buildLinkedInReportChecks(linkedinProjection, true),
    ...aiResult.checks,
  );
  const redFlagsNote = [githubNote, jobMatchNote, aiResult.note].filter(Boolean).join(" ") || undefined;

  const jdMatchScore = jobMatch?.score ?? computeGithubJdMatchScore(resumeDocument, githubScan, jobDescription);
  let legacyReport: ResumeReport = {
    ...withExtraChecks(ruleReport, extra),
    jdMatchScore,
    jobMatch,
  };
  const initialIntelligence = runResumeIntelligence({ parserResult, targetRole, jobDescription, file: fileMeta });
  let report = applyResumeIntelligence(legacyReport, initialIntelligence);
  report = {
    ...report,
    resumeSnapshot: buildResumeReportSnapshot(parserResult),
    // Three is the session budget in evidence-elicitation: enough to move the
    // heaviest category, few enough that answering does not feel like an
    // interrogation.
    evidenceQuestions: findElicitationTargets(resumeDocument, { limit: 3 }).map((target) => ({
      ...buildElicitationQuestion(target),
      reason: target.reason,
    })),
  };
  const builderMarkdown = draftOnly ? resumeText : resumeDocumentToMarkdown(resumeDocument);
  let baseResume: Awaited<ReturnType<typeof saveBaseResume>> | null = null;
  let reportId: string | null = null;

  if (draftOnly) {
    if (existingReportId) {
      const updated = await updateCheckerReportAnalysis(
        userId,
        existingReportId,
        resumeText,
        builderMarkdown,
        report,
        { resumeDocument, targetRole, jobDescription },
      );
      if (updated) reportId = existingReportId;
    }
  } else {
    baseResume = await saveBaseResume({
      userId,
      originalName: fileMeta?.filename ?? null,
      fileBytes,
      fileMime: fileMeta?.mime ?? null,
      fileSize: fileMeta?.sizeBytes ?? null,
      resumeText,
      report,
      targetRole,
      links,
      githubScan,
      extractedDocument,
    });
    if (baseResume) {
      try {
        const profileSync = await getProfileSyncState(userId);
        legacyReport = withExtraChecks(legacyReport, buildProfileSyncReportChecks(profileSync.profile));
        report = applyResumeIntelligence(legacyReport, initialIntelligence);
      } catch (error) {
        apiLogError(req, "resume_check.profile_sync_failed", error);
      }
    }
    if (baseResume?.parserResult) {
      const exactIntelligence = runResumeIntelligence({ parserResult: baseResume.parserResult, targetRole, jobDescription, file: fileMeta });
      report = {
        ...applyResumeIntelligence(report, exactIntelligence),
        resumeSnapshot: buildResumeReportSnapshot(baseResume.parserResult),
      };
      if (baseResume.resumeId) {
        await Promise.all([
          saveResumeIntelligenceAnalysis({
            userId,
            resumeId: baseResume.resumeId,
            resumeVersionId: baseResume.versionId,
            report: exactIntelligence,
          }),
          updateBaseResumeAnalysisProjection({
            userId,
            versionId: baseResume.versionId,
            overallScore: exactIntelligence.overallScore.value,
            report,
          }),
        ]);
      }
    }
    reportId = await saveCheckerReport({
      userId,
      originalName: fileMeta?.filename ?? null,
      resumeText,
      builderMarkdown,
      resumeDocument,
      report,
      redFlagsNote,
      builderSettings: DEFAULT_BUILDER_SETTINGS,
      targetRole,
      jobDescription,
      links,
      githubScan,
      baseResume,
    });
    if (baseResume) after(async () => { await refreshCareerMemoryInBackground(userId); await triggerCareerAgentInBackground(userId, "resume_upload", req); });
  }

  return NextResponse.json({
    report,
    intelligence: report.intelligence,
    redFlagsNote,
    resumeText,
    resumeDocument,
    builderMarkdown,
    builderSettings: DEFAULT_BUILDER_SETTINGS,
    targetRole,
    links,
    githubScan,
    baseResume,
    reportId,
    historyAvailable: Boolean(reportId),
    historyWarning: reportId ? null : unsavedCheckerHistoryWarning(),
  });
}

export const POST = withApiContract(POSTHandler);
