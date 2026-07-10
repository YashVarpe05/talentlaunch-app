import { NextResponse } from "next/server";
import { extractResumeDocument } from "@/lib/resume-document-extractors";
import type { ExtractedResumeDocument } from "@/lib/resume-parser-types";
import { normalizeResumeDocument, parseResumeTextDocument } from "@/lib/resume-parser";
import { runResumeIntelligence } from "@/lib/resume-intelligence";
import { saveResumeIntelligenceAnalysis } from "@/lib/resume-intelligence-repository";
import { applyResumeIntelligence } from "@/lib/resume-intelligence-legacy";
import { AiBusyError, generateResumeRedFlags, matchResumeDeterministic } from "@/lib/ai";
import { saveBaseResume, updateBaseResumeAnalysisProjection } from "@/lib/base-resume";
import { buildGithubEnrichmentChecks, computeGithubJdMatchScore, scanGithubPublicProfile } from "@/lib/github-public-scan";
import { buildRuleReport, normalizeTargetRole, withExtraChecks, type CheckResult } from "@/lib/resume-checker";
import { resumeTextToMarkdown } from "@/lib/resume-checker-builder";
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

export const runtime = "nodejs";

// POST (multipart) { resume: File } OR { resumeText: string }
// The checked resume becomes the user's current Base Resume when persistence
// is configured. LinkedIn is URL reachability-only; GitHub is public read-only enrichment.
export async function POST(req: Request) {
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
      return NextResponse.json({ error: "Resume text too large." }, { status: 400 });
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
      return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 400 });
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

  const ruleReport = buildRuleReport({ resumeText, file: fileMeta, targetRole });
  let redFlagsNote: string | undefined;
  const extra: CheckResult[] = [];
  const links = extractResumeProfileLinks(resumeText);
  const githubScan = await scanGithubPublicProfile({
    githubUrl: links.github?.url,
    username: links.github?.username,
    resumeText,
  }).catch((error) => {
    console.error("[resume/check] github public scan failed:", error);
    redFlagsNote = "GitHub public scan is temporarily unavailable. Your resume report still ran.";
    return null;
  });
  extra.push(...buildGithubEnrichmentChecks(resumeText, githubScan, jobDescription));
  let jobMatch: ReturnType<typeof buildJobMatchIntelligence> | null = null;
  if (jobDescription) {
    try {
      const match = matchResumeDeterministic({ resumeText, jdText: jobDescription });
      jobMatch = buildJobMatchIntelligence({ resumeText, jobDescription, targetRole, match });
      extra.push(...buildJobMatchChecks(jobMatch));
    } catch (error) {
      console.error("[resume/check] job match failed:", error);
      redFlagsNote = [redFlagsNote, "Job-description matching is temporarily unavailable; the rest of the report is complete."].filter(Boolean).join(" ");
    }
  }

  const overLimit = await enforceDailyLimit(userId, user?.current_plan ?? "free", "resume_check");
  if (overLimit) {
    redFlagsNote = "Daily AI limit reached - the checks above are your full report. AI analysis resets tomorrow.";
  } else {
    try {
      extra.push(...(await withAiRequestContext(userId, () =>
        generateResumeRedFlags({ resumeText, targetRole }),
      )));
    } catch (e) {
      if (e instanceof AiBusyError) {
        redFlagsNote = "AI credibility and interview-risk analysis is busy right now - the checks above are ready; try again in a minute.";
      } else {
        console.error("[resume/check] red flags failed:", e);
        redFlagsNote = "AI red-flag analysis is temporarily unavailable.";
      }
    }
  }

  const jdMatchScore = jobMatch?.score ?? computeGithubJdMatchScore(resumeText, githubScan, jobDescription);
  const legacyReport = {
    ...withExtraChecks(ruleReport, extra),
    jdMatchScore,
    jobMatch,
  };
  let report = applyResumeIntelligence(
    legacyReport,
    runResumeIntelligence({ parserResult, targetRole, jobDescription, file: fileMeta }),
  );
  report = { ...report, resumeSnapshot: buildResumeReportSnapshot(parserResult) };
  const builderMarkdown = draftOnly ? resumeText : resumeTextToMarkdown(resumeText);
  let baseResume: Awaited<ReturnType<typeof saveBaseResume>> | null = null;
  let reportId: string | null = null;

  if (draftOnly) {
    if (existingReportId) {
      const updated = await updateCheckerReportAnalysis(userId, existingReportId, resumeText, builderMarkdown, report);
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
      report,
      redFlagsNote,
      builderSettings: DEFAULT_BUILDER_SETTINGS,
      targetRole,
      jobDescription,
      links,
      githubScan,
      baseResume,
    });
  }

  return NextResponse.json({
    report,
    intelligence: report.intelligence,
    redFlagsNote,
    resumeText,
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
