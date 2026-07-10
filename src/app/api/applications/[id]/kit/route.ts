import { NextResponse } from "next/server";
import { AiBusyError, generateApplicationKit, parseCategory } from "@/lib/ai";
import { getApplication, updateApplication } from "@/lib/applications";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  // Kit generation is a paid feature (any paid plan); the tracker itself is free.
  const gate = await requireFeature("application_kit");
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
      { error: "Paste your resume text (the kit is tailored from it)." },
      { status: 400 },
    );
  }
  if (resumeText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Resume text too large." }, { status: 400 });
  }

  const limited = await enforceDailyLimit(userId, gate.user.current_plan, "application_kit");
  if (limited) return limited;

  try {
    const kit = await withAiRequestContext(userId, () =>
      generateApplicationKit({
        resumeText,
        jdText: application.jd_text,
        company: application.company,
        roleTitle: application.role_title,
        category,
      }),
    );
    const updated = await updateApplication(userId, id, { kit });
    return NextResponse.json({ application: updated ?? { ...application, kit } });
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    console.error("[applications/kit] failed:", e);
    return NextResponse.json({ error: "Kit generation is unavailable — try again." }, { status: 502 });
  }
}
