import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { after } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { AiBusyError, analyzeLinkedIn } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";
import { linkedInArchiveToProfileText } from "@/lib/linkedin-export";
import { normalizeLinkedInUrl } from "@/lib/resume-links";
import { getCurrentBaseResume } from "@/lib/base-resume";
import { buildCanonicalResumeDocument, normalizeCanonicalResumeDocument } from "@/lib/resume-foundation";
import { buildLinkedInIntelligence, toLinkedInIntelligenceProjection, type LinkedInImportSource } from "@/lib/linkedin-intelligence";
import { clearLinkedInAnalysis, persistLinkedInAnalysis, type StoredLinkedInAnalysis } from "@/lib/linkedin-repository";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";

export const runtime = "nodejs";

const MAX_LINKEDIN_ARCHIVE_BYTES = 20 * 1024 * 1024;

async function POSTHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_LINKEDIN_ARCHIVE_BYTES + 1024 * 1024) {
    return NextResponse.json({ error: "LinkedIn analysis request too large." }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a multipart LinkedIn analysis request." }, { status: 400 });
  const file = form.get("profile");
  const manualProfileText = String(form.get("manualProfileText") ?? "").trim();
  const profileUrlRaw = String(form.get("profileUrl") ?? "").trim();

  const hasFile = file instanceof File && file.size > 0;
  const archiveUpload = hasFile && (file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip");
  const pdfUpload = hasFile && (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf");
  if (!hasFile && !manualProfileText) return NextResponse.json({ error: "Upload your LinkedIn data export/profile PDF or paste your own profile details." }, { status: 400 });
  if (hasFile && !archiveUpload && !pdfUpload) return NextResponse.json({ error: "Upload a LinkedIn data-export ZIP or profile PDF." }, { status: 400 });
  if (hasFile) {
    const maxBytes = archiveUpload ? MAX_LINKEDIN_ARCHIVE_BYTES : MAX_UPLOAD_BYTES;
    if (file.size > maxBytes) return NextResponse.json({ error: `File too large (max ${archiveUpload ? 20 : 5} MB).` }, { status: 413 });
  }
  if (manualProfileText.length > MAX_TEXT_CHARS) return NextResponse.json({ error: "Manual LinkedIn profile text is too large." }, { status: 413 });

  const profileUrl = profileUrlRaw ? normalizeLinkedInUrl(profileUrlRaw) : null;
  if (profileUrlRaw && !profileUrl) {
    return NextResponse.json({ error: "LinkedIn URL must look like linkedin.com/in/your-name." }, { status: 400 });
  }

  let profileText: string;
  let source: LinkedInImportSource;
  let sourceDetails: Awaited<ReturnType<typeof linkedInArchiveToProfileText>>["counts"] | null = null;
  try {
    if (!hasFile) {
      profileText = manualProfileText;
      source = "manual";
    } else if (archiveUpload) {
      const archive = await linkedInArchiveToProfileText(new Uint8Array(await file.arrayBuffer()));
      profileText = archive.profileText;
      sourceDetails = archive.counts;
      source = "data_export";
    } else {
      profileText = await extractResumeText(file);
      source = "pdf";
    }
  } catch {
    return NextResponse.json(
      { error: archiveUpload ? "Couldn't read that LinkedIn data export." : pdfUpload ? "Couldn't read that PDF." : "Couldn't read those profile details." },
      { status: 400 },
    );
  }
  if (profileUrl && !profileText.toLowerCase().includes(profileUrl.toLowerCase())) {
    profileText = `${profileText.trim()}\n\nContact\n${profileUrl}\n`;
  }
  if (profileText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      {
        error: source === "manual"
          ? "Paste enough profile detail to analyze your headline, About, experience, and skills."
          : archiveUpload
            ? "That data export does not contain enough profile information."
            : "That PDF looks empty or image-based - export your profile with LinkedIn's Save to PDF action.",
      },
      { status: 400 },
    );
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "linkedin_analyze");
  if (limited) return limited;

  try {
    const baseResume = await getCurrentBaseResume(gate.user.id);
    const githubEvidence = baseResume?.github_scan
      ? JSON.stringify({
          topLanguages: baseResume.github_scan.topLanguages,
          featuredRepos: baseResume.github_scan.featuredRepos?.map((repo) => ({ name: repo.name, description: repo.description, language: repo.language })),
        })
      : "";
    const result = await withAiRequestContext(gate.user.id, () => analyzeLinkedIn({
      profileText,
      resumeText: baseResume?.resume_text ?? "",
      githubEvidence,
    }));
    let resumeDocument = null;
    if (baseResume?.parsed_data) {
      try {
        resumeDocument = normalizeCanonicalResumeDocument(baseResume.parsed_data);
      } catch {
        try {
          if (baseResume.resume_text) resumeDocument = buildCanonicalResumeDocument(baseResume.resume_text, { source: "migration" }).document;
        } catch {
          resumeDocument = null;
        }
      }
    }
    const intelligence = buildLinkedInIntelligence({
      profileText,
      profileUrl,
      source,
      resumeDocument,
      githubScan: baseResume?.github_scan ?? null,
    });
    const persistedResult: StoredLinkedInAnalysis = { ...result, source, sourceDetails, intelligence };
    // History persist after the response is sent — never delays the result.
    const userId = gate.user.id;
    after(async () => {
      try {
        await persistLinkedInAnalysis({
          userId,
          baseResumeVersionId: baseResume?.resume_version_id ?? null,
          profileUrl: intelligence.profile.profileUrl,
          result: persistedResult,
          projection: toLinkedInIntelligenceProjection(intelligence),
        });
        await refreshCareerMemoryInBackground(userId);
      } catch (error) {
        apiLogError(req, "linkedin.history_persist_failed", error);
      }
    });
    return NextResponse.json(persistedResult);
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    apiLogError(req, "linkedin.analysis_failed", e);
    return NextResponse.json({ error: "Analysis service is unavailable — try again." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);

async function DELETEHandler() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await clearLinkedInAnalysis(userId);
  return NextResponse.json({ cleared: true });
}

export const DELETE = withApiContract(DELETEHandler);
