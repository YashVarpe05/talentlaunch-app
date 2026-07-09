import { NextResponse } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { AiBusyError, generateLinkedInDiff, generateResumeRedFlags } from "@/lib/ai";
import { buildRuleReport, withExtraChecks, type CheckResult } from "@/lib/resume-checker";
import { resumeTextToMarkdown } from "@/lib/resume-checker-builder";
import { saveCheckerReport } from "@/lib/resume-checker-history";
import { unsavedCheckerHistoryWarning } from "@/lib/resume-checker-persistence";
import { getAuthUserId } from "@/lib/server-auth";
import { DEFAULT_BUILDER_SETTINGS } from "@/lib/resume-templates";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";

export const runtime = "nodejs";

// POST (multipart) { resume: File }  OR  { resumeText: string }
// → { report, redFlagsNote? }
// Free Enhancv-style report: rule checks always run; the LLM HR-red-flags
// layer runs when AI is configured and the user is under the daily cap.
export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await ensureAppUser();

  const form = await req.formData();
  const file = form.get("resume");
  const linkedinFile = form.get("linkedin");
  const resumeTextField = String(form.get("resumeText") ?? "").trim();

  let resumeText: string;
  let fileMeta: { filename?: string; sizeBytes?: number; mime?: string } | undefined;

  if (resumeTextField) {
    if (resumeTextField.length > MAX_TEXT_CHARS) {
      return NextResponse.json({ error: "Resume text too large." }, { status: 400 });
    }
    resumeText = resumeTextField;
  } else if (file instanceof File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 400 });
    }
    fileMeta = { filename: file.name, sizeBytes: file.size, mime: file.type };
    try {
      resumeText = await extractResumeText(file);
    } catch {
      return NextResponse.json({ error: "Couldn't read that file. Upload a text-based PDF or DOCX." }, { status: 400 });
    }
  } else {
    return NextResponse.json({ error: "Attach your resume (PDF or DOCX)." }, { status: 400 });
  }

  if (resumeText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      { error: "Your resume looks empty or image-based — ATS can't read it. Upload a text PDF/DOCX." },
      { status: 400 },
    );
  }

  // Optional LinkedIn PDF for the compatibility cross-check.
  let linkedinText: string | undefined;
  if (linkedinFile instanceof File && linkedinFile.size > 0) {
    if (linkedinFile.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "LinkedIn file too large (max 5 MB)." }, { status: 400 });
    }
    try {
      const t = await extractResumeText(linkedinFile);
      if (t.replace(/\s/g, "").length >= 50) linkedinText = t;
    } catch {
      // A bad LinkedIn upload shouldn't fail the whole report — skip it.
    }
  }

  // Rule report always — this is the complete free core.
  const ruleReport = buildRuleReport({ resumeText, file: fileMeta });
  let redFlagsNote: string | undefined;
  const extra: CheckResult[] = [];

  // LLM checks: gated by a soft daily cap (skipped, never blocked).
  const overLimit = await enforceDailyLimit(userId, user?.current_plan ?? "free", "resume_check");
  if (overLimit) {
    redFlagsNote = "Daily AI limit reached — the checks above are your full report. AI analysis resets tomorrow.";
  } else {
    try {
      extra.push(...(await generateResumeRedFlags({ resumeText })));
    } catch (e) {
      if (e instanceof AiBusyError) {
        redFlagsNote = "AI credibility & interview-risk analysis is busy right now — the checks above are ready; try again in a minute.";
      } else {
        console.error("[resume/check] red flags failed:", e);
        redFlagsNote = "AI red-flag analysis is temporarily unavailable.";
      }
    }
    if (linkedinText) {
      try {
        extra.push(...(await generateLinkedInDiff({ resumeText, linkedinText })));
      } catch (e) {
        if (!(e instanceof AiBusyError)) console.error("[resume/check] linkedin diff failed:", e);
        redFlagsNote = redFlagsNote ?? "LinkedIn compatibility check is busy right now — try again in a minute.";
      }
    }
  }

  const report = withExtraChecks(ruleReport, extra);
  const builderMarkdown = resumeTextToMarkdown(resumeText);
  const reportId = await saveCheckerReport({
    userId,
    originalName: fileMeta?.filename ?? null,
    resumeText,
    builderMarkdown,
    report,
    redFlagsNote,
    builderSettings: DEFAULT_BUILDER_SETTINGS,
  });

  return NextResponse.json({
    report,
    redFlagsNote,
    resumeText,
    builderMarkdown,
    builderSettings: DEFAULT_BUILDER_SETTINGS,
    reportId,
    historyAvailable: Boolean(reportId),
    historyWarning: reportId ? null : unsavedCheckerHistoryWarning(),
  });
}
