import { NextResponse } from "next/server";
import { after } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { AiBusyError, analyzeLinkedIn, parseCategory } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const gate = await requireFeature("linkedin");
  if (gate.response) return gate.response;

  const form = await req.formData();
  const file = form.get("profile");
  const jdText = String(form.get("jd") ?? "").trim();
  const category = parseCategory(form.get("category"));

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload your LinkedIn profile PDF." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 400 });
  }
  if (jdText.length < 30 || jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Paste the target job description." }, { status: 400 });
  }

  let profileText: string;
  try {
    profileText = await extractResumeText(file);
  } catch {
    return NextResponse.json({ error: "Couldn't read that PDF." }, { status: 400 });
  }
  if (profileText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      { error: "That PDF looks empty or image-based — export your profile via LinkedIn's 'Save to PDF'." },
      { status: 400 },
    );
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "linkedin_analyze");
  if (limited) return limited;

  try {
    const result = await analyzeLinkedIn({ profileText, jdText, category });
    // History persist after the response is sent — never delays the result.
    const userId = gate.user.id;
    after(async () => {
      const supabase = getSupabaseAdmin();
      if (!supabase) return;
      const { error } = await supabase.from("linkedin_audits").insert({
        user_id: userId,
        score: result.score,
        checklist: result, // full report (checklist, rewrites, breakdown, post ideas)
      });
      if (error) console.error("[linkedin/analyze] history persist failed:", error.message);
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    console.error("[linkedin/analyze] failed:", e);
    return NextResponse.json({ error: "Analysis service is unavailable — try again." }, { status: 502 });
  }
}
