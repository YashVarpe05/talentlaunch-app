import { NextResponse } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { AiBusyError, generateResumeRedFlags, matchResumeDeterministic } from "@/lib/ai";
import { saveBaseResume } from "@/lib/base-resume";
import { buildGithubEnrichmentChecks, computeGithubJdMatchScore, scanGithubPublicProfile } from "@/lib/github-public-scan";
import { buildRuleReport, normalizeTargetRole, withExtraChecks, type CheckResult } from "@/lib/resume-checker";
import { resumeTextToMarkdown } from "@/lib/resume-checker-builder";
import { buildJobMatchChecks, buildJobMatchIntelligence } from "@/lib/resume-job-intelligence";
import { saveCheckerReport, updateCheckerReportAnalysis } from "@/lib/resume-checker-history";
import { unsavedCheckerHistoryWarning } from "@/lib/resume-checker-persistence";
import { extractResumeProfileLinks } from "@/lib/resume-links";
import { getAuthUserId } from "@/lib/server-auth";
import { DEFAULT_BUILDER_SETTINGS } from "@/lib/resume-templates";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

// POST (multipart) { resume: File } OR { resumeText: string }
// The checked resume becomes the user's current Base Resume when persistence
// is configured. LinkedIn is URL reachability-only; GitHub is public read-only enrichment.
export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await ensureAppUser();

  const form = await req.formData();
  const file = form.get("resume");
  const resumeTextField = String(form.get("resumeText") ?? "").trim();
  const draftOnly = form.get("mode") === "draft";
  const existingReportId = String(form.get("reportId") ?? "").trim().slice(0, 100);
  const targetRole = normalizeTargetRole(String(form.get("targetRole") ?? ""));
  const jobDescription = String(form.get("jobDescription") ?? "").replace(/\s+/g, " ").trim().slice(0, 6000) || null;

  if (!targetRole) {
    return NextResponse.json({ error: "Choose the target role you want this resume evaluated for." }, { status: 400 });
  }

  let resumeText: string;
  let fileMeta: { filename?: string; sizeBytes?: number; mime?: string } | undefined;
  let fileBytes: Uint8Array | null = null;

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
    fileMeta = { filename: file.name, sizeBytes: file.size, mime: file.type };
    try {
      resumeText = await extractResumeText(file);
      fileBytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return NextResponse.json({ error: "Couldn't read that file. Upload a text-based PDF or DOCX." }, { status: 400 });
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
  const report = {
    ...withExtraChecks(ruleReport, extra),
    jdMatchScore,
    jobMatch,
  };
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
    });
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
