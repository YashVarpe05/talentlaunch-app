import { NextResponse } from "next/server";
import { AiBusyError, improveResumeLine } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

const KINDS = new Set(["bullet", "para", "heading", "summary"]);

// POST { text, kind, jdText? } → { improved } — rewrite one resume line.
export async function POST(req: Request) {
  // Part of the paid optimize feature — same gate as the editor it lives in.
  const gate = await requireFeature("resume_optimize");
  if (gate.response) return gate.response;

  const body = await req.json().catch(() => ({}));
  const text = String(body?.text ?? "").trim();
  const kind = String(body?.kind ?? "bullet");
  const jdText = typeof body?.jdText === "string" ? body.jdText : undefined;

  if (!text) return NextResponse.json({ error: "Nothing to improve." }, { status: 400 });
  if (text.length > 2000) return NextResponse.json({ error: "That line is too long to improve." }, { status: 400 });
  if (!KINDS.has(kind)) return NextResponse.json({ error: "Invalid block kind." }, { status: 400 });
  if (jdText && jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Job description too large." }, { status: 400 });
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "resume_optimize");
  if (limited) return limited;

  try {
    const improved = await withAiRequestContext(gate.user.id, () =>
      improveResumeLine({ text, kind: kind as "bullet" | "para" | "heading" | "summary", jdText }),
    );
    return NextResponse.json({ improved });
  } catch (e) {
    if (e instanceof AiBusyError) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error("[resume/improve] failed:", e);
    return NextResponse.json({ error: "Couldn't improve that line — try again." }, { status: 502 });
  }
}
