import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { extractResumeText } from "@/lib/extract";
import { optimizeResume, type Category } from "@/lib/ai";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Plan gate — server-side enforcement (not just the UI).
  const user = await ensureAppUser();
  if (!planAllows(user?.current_plan ?? "free", "resume_optimize")) {
    return NextResponse.json(
      { error: "Optimizing your resume needs a paid plan." },
      { status: 403 },
    );
  }

  const form = await req.formData();
  const file = form.get("resume");
  const jdText = String(form.get("jd") ?? "").trim();
  const categoryRaw = String(form.get("category") ?? "");
  const category = (["dsa", "web_dev", "ai_ml"].includes(categoryRaw)
    ? categoryRaw
    : undefined) as Category | undefined;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Resume file required." }, { status: 400 });
  }
  if (jdText.length < 30) {
    return NextResponse.json({ error: "Job description required." }, { status: 400 });
  }

  let resumeText: string;
  try {
    resumeText = await extractResumeText(file);
  } catch {
    return NextResponse.json({ error: "Couldn't read that file." }, { status: 400 });
  }

  const result = await optimizeResume({ resumeText, jdText, category });
  return NextResponse.json(result);
}
