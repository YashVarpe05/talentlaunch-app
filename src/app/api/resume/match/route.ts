import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { extractResumeText } from "@/lib/extract";
import { matchResume, type Category } from "@/lib/ai";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get("resume");
  const jdText = String(form.get("jd") ?? "").trim();
  const categoryRaw = String(form.get("category") ?? "");
  const category = (["dsa", "web_dev", "ai_ml"].includes(categoryRaw)
    ? categoryRaw
    : undefined) as Category | undefined;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach your resume." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 400 });
  }
  if (jdText.length < 30) {
    return NextResponse.json(
      { error: "Paste a fuller job description (at least a few lines)." },
      { status: 400 },
    );
  }

  let resumeText: string;
  try {
    resumeText = await extractResumeText(file);
  } catch {
    return NextResponse.json(
      { error: "Couldn't read that file. Upload a text-based PDF or DOCX." },
      { status: 400 },
    );
  }
  if (resumeText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      { error: "Your resume looks empty or image-based — ATS can't read it. Upload a text PDF/DOCX." },
      { status: 400 },
    );
  }

  const result = await matchResume({ resumeText, jdText, category });
  return NextResponse.json(result);
}
