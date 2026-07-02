import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { matchResume, type Category } from "@/lib/ai";

export const runtime = "nodejs";

// Live re-scoring while the user edits the optimized resume.
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { resumeText, jdText, category } = await req.json().catch(() => ({}));
  if (typeof resumeText !== "string" || typeof jdText !== "string" || jdText.trim().length < 30) {
    return NextResponse.json({ error: "resumeText and jdText required." }, { status: 400 });
  }

  const result = await matchResume({
    resumeText,
    jdText,
    category: category as Category | undefined,
  });
  return NextResponse.json(result);
}
