import { NextResponse } from "next/server";
import { AiBusyError, generateInterviewPrep, parseCategory } from "@/lib/ai";
import { getApplication, updateApplication } from "@/lib/applications";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  // Interview prep is a paid feature (any paid plan), same gate as kits.
  const gate = await requireFeature("interview_prep");
  if (gate.response) return gate.response;
  const userId = gate.user.id;

  const { id } = await ctx.params;
  const application = await getApplication(userId, id);
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const resumeText = String(body?.resumeText ?? "").trim();
  const category = parseCategory(body?.category);

  if (resumeText.length < 100) {
    return NextResponse.json(
      { error: "Paste your resume text (the prep is grounded in it)." },
      { status: 400 },
    );
  }
  if (resumeText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Resume text too large." }, { status: 400 });
  }

  const limited = await enforceDailyLimit(userId, gate.user.current_plan, "interview_prep");
  if (limited) return limited;

  try {
    const interview_prep = await withAiRequestContext(userId, () =>
      generateInterviewPrep({
        resumeText,
        jdText: application.jd_text,
        company: application.company,
        roleTitle: application.role_title,
        category,
      }),
    );
    const updated = await updateApplication(userId, id, { interview_prep });
    return NextResponse.json({ application: updated ?? { ...application, interview_prep } });
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    console.error("[applications/interview] failed:", e);
    return NextResponse.json(
      { error: "Interview prep is unavailable — try again." },
      { status: 502 },
    );
  }
}
