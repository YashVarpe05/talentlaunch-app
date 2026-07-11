import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { after } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { AiBusyError, analyzeLinkedIn, parseCategory } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";
import { linkedInArchiveToProfileText } from "@/lib/linkedin-export";
import { normalizeLinkedInUrl } from "@/lib/resume-links";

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
  const jdText = String(form.get("jd") ?? "").trim();
  const profileUrlRaw = String(form.get("profileUrl") ?? "").trim();
  const targetCount = Math.max(1, Math.min(3, Number(form.get("targetCount")) || 1));
  const category = parseCategory(form.get("category"));

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload your LinkedIn data export or profile PDF." }, { status: 400 });
  }
  const archiveUpload = file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip";
  const pdfUpload = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
  if (!archiveUpload && !pdfUpload) {
    return NextResponse.json({ error: "Upload a LinkedIn data-export ZIP or profile PDF." }, { status: 400 });
  }
  const maxBytes = archiveUpload ? MAX_LINKEDIN_ARCHIVE_BYTES : MAX_UPLOAD_BYTES;
  if (file.size > maxBytes) {
    return NextResponse.json({ error: `File too large (max ${archiveUpload ? 20 : 5} MB).` }, { status: 413 });
  }
  if (jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Target job description too large." }, { status: 413 });
  }

  const profileUrl = profileUrlRaw ? normalizeLinkedInUrl(profileUrlRaw) : null;
  if (profileUrlRaw && !profileUrl) {
    return NextResponse.json({ error: "LinkedIn URL must look like linkedin.com/in/your-name." }, { status: 400 });
  }

  let profileText: string;
  let source: "data_export" | "pdf";
  let sourceDetails: Awaited<ReturnType<typeof linkedInArchiveToProfileText>>["counts"] | null = null;
  try {
    if (archiveUpload) {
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
      { error: archiveUpload ? "Couldn't read that LinkedIn data export." : "Couldn't read that PDF." },
      { status: 400 },
    );
  }
  if (profileUrl && !profileText.toLowerCase().includes(profileUrl.toLowerCase())) {
    profileText = `${profileText.trim()}\n\nContact\n${profileUrl}\n`;
  }
  if (profileText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      {
        error: archiveUpload
          ? "That data export does not contain enough profile information."
          : "That PDF looks empty or image-based - export your profile with LinkedIn's Save to PDF action.",
      },
      { status: 400 },
    );
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "linkedin_analyze");
  if (limited) return limited;

  try {
    const result = await withAiRequestContext(gate.user.id, () =>
      analyzeLinkedIn({ profileText, jdText, category }),
    );
    const persistedResult = { ...result, source, sourceDetails, targetCount };
    // History persist after the response is sent — never delays the result.
    const userId = gate.user.id;
    after(async () => {
      const supabase = getSupabaseAdmin();
      if (!supabase) return;
      const { error } = await supabase.from("linkedin_audits").insert({
        user_id: userId,
        score: result.score,
        checklist: persistedResult, // full report plus source and target metadata
      });
      if (error) apiLogError(req, "linkedin.history_persist_failed", error);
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
