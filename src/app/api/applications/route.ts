import { NextResponse } from "next/server";
import { createApplication, listApplications } from "@/lib/applications";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ applications: await listApplications(userId) });
}

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const company = String(body?.company ?? "").trim();
  const roleTitle = String(body?.roleTitle ?? "").trim();
  const jdText = String(body?.jdText ?? "").trim();

  if (!company || company.length > 200) {
    return NextResponse.json({ error: "Company is required." }, { status: 400 });
  }
  if (!roleTitle || roleTitle.length > 200) {
    return NextResponse.json({ error: "Role title is required." }, { status: 400 });
  }
  if (jdText.length < 30 || jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Paste the job description (at least a few lines)." }, { status: 400 });
  }

  const application = await createApplication(userId, { company, roleTitle, jdText });
  if (!application) return NextResponse.json({ error: "Couldn't save the application." }, { status: 500 });
  return NextResponse.json({ application }, { status: 201 });
}
