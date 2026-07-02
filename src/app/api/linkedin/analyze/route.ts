import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { extractResumeText } from "@/lib/extract";
import { analyzeLinkedIn, type Category } from "@/lib/ai";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const user = await ensureAppUser();
  if (!planAllows(user?.current_plan ?? "free", "linkedin")) {
    return NextResponse.json(
      { error: "LinkedIn optimization needs the Resume + LinkedIn plan." },
      { status: 403 },
    );
  }

  const form = await req.formData();
  const file = form.get("profile");
  const jdText = String(form.get("jd") ?? "").trim();
  const categoryRaw = String(form.get("category") ?? "");
  const category = (["dsa", "web_dev", "ai_ml"].includes(categoryRaw)
    ? categoryRaw
    : undefined) as Category | undefined;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload your LinkedIn profile PDF." }, { status: 400 });
  }
  if (jdText.length < 30) {
    return NextResponse.json({ error: "Paste the target job description." }, { status: 400 });
  }

  let profileText: string;
  try {
    profileText = await extractResumeText(file);
  } catch {
    return NextResponse.json({ error: "Couldn't read that PDF." }, { status: 400 });
  }

  const result = await analyzeLinkedIn({ profileText, jdText, category });
  return NextResponse.json(result);
}
